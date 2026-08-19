import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { emailQueue, DEFAULT_JOB_OPTIONS, SEND_EMAIL_JOB_NAME } from "../queues/emailQueue.js";
import type { EmailJobQueuePayload } from "../types/index.js";

export class NoSenderConfiguredError extends Error {
  constructor() {
    super(
      "No Sender configured. Run `npm run seed --workspace backend` to create one from ETHEREAL_USER/ETHEREAL_PASS."
    );
    this.name = "NoSenderConfiguredError";
  }
}

export async function getDefaultSender() {
  const sender = await prisma.sender.findFirst({ orderBy: { createdAt: "asc" } });
  if (!sender) throw new NoSenderConfiguredError();
  return sender;
}

export interface ScheduleBatchInput {
  subject: string;
  body: string;
  recipients: string[]; // already trimmed, validated, deduped
  startTime: Date;
  delayBetweenEmailsMs: number;
  hourlyLimit?: number;
}

export interface ScheduleBatchResult {
  batchId: string;
  totalRecipients: number;
}

/**
 * Creates the Batch + one EmailJob row per recipient (status='pending',
 * bullJobId=null), then enqueues one BullMQ delayed job per recipient.
 *
 * Ordering matters for crash-safety: Postgres rows are committed BEFORE
 * anything is enqueued. If the process dies between the two steps, the rows
 * are left as status='pending' with bullJobId=null — exactly what
 * reconciliation.ts looks for on the next boot, so nothing is lost. Nothing
 * enqueues before its row exists, so nothing can be processed (and
 * potentially sent) without a durable record.
 */
export async function scheduleBatch(input: ScheduleBatchInput): Promise<ScheduleBatchResult> {
  const sender = await getDefaultSender();

  const batch = await prisma.batch.create({
    data: {
      subject: input.subject,
      body: input.body,
      startTime: input.startTime,
      delayBetweenEmailsMs: input.delayBetweenEmailsMs,
      hourlyLimit: input.hourlyLimit ?? null,
      senderId: sender.id,
    },
  });

  const rows = input.recipients.map((recipientEmail, index) => ({
    id: randomUUID(),
    batchId: batch.id,
    senderId: sender.id,
    recipientEmail,
    sequence: index,
    scheduledAt: new Date(input.startTime.getTime() + index * input.delayBetweenEmailsMs),
    idempotencyKey: `${batch.id}:${recipientEmail}`,
  }));

  await prisma.emailJob.createMany({
    data: rows.map((row) => ({ ...row, status: "pending" as const })),
  });

  const bulkJobs = rows.map((row) => ({
    name: SEND_EMAIL_JOB_NAME,
    data: {
      emailJobId: row.id,
      batchId: row.batchId,
      senderId: row.senderId,
      recipientEmail: row.recipientEmail,
      sequence: row.sequence,
      idempotencyKey: row.idempotencyKey,
    } satisfies EmailJobQueuePayload,
    opts: {
      jobId: row.id, // deterministic: also lets BullMQ dedupe an accidental re-add
      delay: Math.max(0, row.scheduledAt.getTime() - Date.now()),
      ...DEFAULT_JOB_OPTIONS,
    },
  }));

  // addBulk pipelines the Redis writes — needed to keep a 1000+ recipient
  // POST /api/schedule fast instead of doing 1000 sequential round trips.
  await emailQueue.addBulk(bulkJobs);

  // Bulk-flip status now that every job is confirmed enqueued. bullJobId is
  // always equal to the row's own id (see jobId above) — that's a constant
  // expression Prisma's typed update API can't express in one statement at
  // this scale, so a single raw UPDATE stands in for 1000+ individual
  // updates.
  await prisma.$executeRaw`
    UPDATE "EmailJob"
    SET "status" = 'scheduled'::"EmailJobStatus", "bullJobId" = "id"
    WHERE "batchId" = ${batch.id} AND "status" = 'pending'::"EmailJobStatus"
  `;

  return { batchId: batch.id, totalRecipients: rows.length };
}
