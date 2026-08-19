import { Worker, type Job } from "bullmq";
import { createRedisConnection } from "../lib/redis.js";
import { prisma } from "../lib/prisma.js";
import { getTransporter } from "../lib/mailer.js";
import { env } from "../config/env.js";
import {
  checkAndReserveHourlySlot,
  claimResequenceSlot,
  getHourBucket,
  getNextHourBucket,
  hourBucketStart,
} from "../services/rateLimiter.js";
import { EMAIL_QUEUE_NAME, SEND_EMAIL_JOB_NAME, DEFAULT_JOB_OPTIONS, emailQueue } from "./emailQueue.js";
import type { EmailJobQueuePayload } from "../types/index.js";

async function processEmailJob(job: Job<EmailJobQueuePayload>): Promise<void> {
  const { emailJobId, batchId, senderId, recipientEmail } = job.data;

  const emailJob = await prisma.emailJob.findUnique({ where: { id: emailJobId } });
  if (!emailJob) {
    // Row is gone (shouldn't happen outside manual DB edits) — nothing to do.
    return;
  }

  // Idempotency guard #1: a redelivered/duplicate job for an already-sent
  // row is a no-op, never a re-send.
  if (emailJob.status === "sent") return;

  const batch = await prisma.batch.findUniqueOrThrow({
    where: { id: batchId },
    include: { sender: true },
  });

  const effectiveSenderLimit = Math.min(
    batch.hourlyLimit ?? Number.POSITIVE_INFINITY,
    env.MAX_EMAILS_PER_HOUR_PER_SENDER
  );

  const currentBucket = getHourBucket(new Date());
  const reserved = await checkAndReserveHourlySlot({
    senderId,
    hourBucket: currentBucket,
    senderLimit: effectiveSenderLimit,
    globalLimit: env.MAX_EMAILS_PER_HOUR,
  });

  if (!reserved) {
    // Hourly cap hit. This is NOT a failure — bump the job into the next
    // hour window instead of failing/retrying it. The current BullMQ job
    // completes successfully (its job was "figure out where this email
    // goes next"); a new BullMQ job carries the actual send forward.
    const targetBucket = getNextHourBucket(currentBucket);
    const slot = await claimResequenceSlot(batchId, targetBucket);
    const spacing = Math.max(batch.delayBetweenEmailsMs, env.MIN_DELAY_MS);
    const newScheduledAt = new Date(hourBucketStart(targetBucket).getTime() + slot * spacing);
    const newBullJobId = `${emailJobId}:bump:${targetBucket}`;

    await prisma.emailJob.update({
      where: { id: emailJobId },
      data: { scheduledAt: newScheduledAt, status: "scheduled", bullJobId: newBullJobId },
    });

    await emailQueue.add(SEND_EMAIL_JOB_NAME, job.data, {
      jobId: newBullJobId,
      delay: Math.max(0, newScheduledAt.getTime() - Date.now()),
      ...DEFAULT_JOB_OPTIONS,
    });

    return;
  }

  // Idempotency guard #2: re-check right before sending, in case another
  // worker (or a redelivery of this same job) already sent it while we were
  // doing the rate-limit check above.
  const fresh = await prisma.emailJob.findUnique({ where: { id: emailJobId } });
  if (fresh?.status === "sent") return;

  try {
    const transporter = getTransporter(batch.sender);
    await transporter.sendMail({
      from: `"${batch.sender.name}" <${batch.sender.email}>`,
      to: recipientEmail,
      subject: batch.subject,
      text: batch.body,
    });

    await prisma.emailJob.update({
      where: { id: emailJobId },
      data: { status: "sent", sentAt: new Date(), attempts: { increment: 1 } },
    });
  } catch (err) {
    await prisma.emailJob.update({
      where: { id: emailJobId },
      data: { attempts: { increment: 1 } },
    });
    // Rethrow so BullMQ applies its attempts/backoff policy. Terminal
    // failure (attempts exhausted) is recorded by the `failed` listener
    // below — not here, since this may still be retried successfully.
    throw err;
  }
}

export function startWorker(): Worker<EmailJobQueuePayload> {
  const worker = new Worker<EmailJobQueuePayload>(EMAIL_QUEUE_NAME, processEmailJob, {
    connection: createRedisConnection(),
    concurrency: env.WORKER_CONCURRENCY,
    // Enforces MIN_DELAY_MS as a floor between sends queue-wide, using
    // BullMQ's own limiter rather than manual sleeps.
    limiter: { max: 1, duration: env.MIN_DELAY_MS },
  });

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const attemptsMade = job.attemptsMade;
    const attemptsAllowed = job.opts.attempts ?? 1;
    if (attemptsMade < attemptsAllowed) return; // will retry — not terminal yet

    await prisma.emailJob.update({
      where: { id: job.data.emailJobId },
      data: { status: "failed", failureReason: String(err?.message ?? err) },
    });
  });

  worker.on("error", (err) => {
    console.error("[worker] connection error:", err);
  });

  return worker;
}
