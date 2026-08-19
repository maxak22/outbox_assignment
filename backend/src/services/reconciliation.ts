import { prisma } from "../lib/prisma.js";
import { emailQueue, SEND_EMAIL_JOB_NAME, DEFAULT_JOB_OPTIONS } from "../queues/emailQueue.js";
import type { EmailJobQueuePayload } from "../types/index.js";

/**
 * Restart-safety reconciliation, run once on API server boot.
 *
 * scheduler.ts writes the EmailJob row (status='pending') BEFORE calling
 * BullMQ's addBulk(). If the process crashes in that window — after the
 * Postgres commit, before the Redis enqueue is confirmed — the row is left
 * durable but the job was never queued, so it would otherwise sit forever
 * and silently never send.
 *
 * On boot we find every EmailJob still in 'pending' and, for each one,
 * check whether BullMQ already has a job for it (jobId == EmailJob.id,
 * deterministic by construction). If not, we re-enqueue it with whatever
 * delay is left before its scheduledAt (0 if that time has already passed —
 * BullMQ processes it immediately). If BullMQ *does* already have it
 * (e.g. the crash happened right after addBulk but before the status
 * flip), we just fix up the row instead of enqueuing a duplicate.
 */
export async function reconcilePendingJobs(): Promise<{ found: number; requeued: number; fixedUp: number }> {
  const pending = await prisma.emailJob.findMany({ where: { status: "pending" } });

  let requeued = 0;
  let fixedUp = 0;

  for (const job of pending) {
    const existing = await emailQueue.getJob(job.id);

    if (existing) {
      await prisma.emailJob.update({
        where: { id: job.id },
        data: { status: "scheduled", bullJobId: existing.id },
      });
      fixedUp++;
      continue;
    }

    const payload: EmailJobQueuePayload = {
      emailJobId: job.id,
      batchId: job.batchId,
      senderId: job.senderId,
      recipientEmail: job.recipientEmail,
      sequence: job.sequence,
      idempotencyKey: job.idempotencyKey,
    };

    await emailQueue.add(SEND_EMAIL_JOB_NAME, payload, {
      jobId: job.id,
      delay: Math.max(0, job.scheduledAt.getTime() - Date.now()),
      ...DEFAULT_JOB_OPTIONS,
    });

    await prisma.emailJob.update({
      where: { id: job.id },
      data: { status: "scheduled", bullJobId: job.id },
    });
    requeued++;
  }

  return { found: pending.length, requeued, fixedUp };
}
