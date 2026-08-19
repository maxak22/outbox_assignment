import { describe, it, expect, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma.js";
import { emailQueue } from "../src/queues/emailQueue.js";
import { reconcilePendingJobs } from "../src/services/reconciliation.js";
import { resetDb, ensureTestSender } from "./helpers.js";

describe("reconcilePendingJobs", () => {
  beforeEach(resetDb);

  it("enqueues a BullMQ job for a pending row that was never enqueued (crash-before-enqueue)", async () => {
    const sender = await ensureTestSender();
    const batch = await prisma.batch.create({
      data: {
        subject: "Orphan test",
        body: "body",
        startTime: new Date(),
        delayBetweenEmailsMs: 1000,
        senderId: sender.id,
      },
    });

    const jobId = randomUUID();
    await prisma.emailJob.create({
      data: {
        id: jobId,
        batchId: batch.id,
        senderId: sender.id,
        recipientEmail: "orphan@example.test",
        sequence: 0,
        status: "pending",
        scheduledAt: new Date(Date.now() + 60_000),
        bullJobId: null,
        idempotencyKey: `${batch.id}:orphan@example.test`,
      },
    });

    // Sanity check on the fixture: nothing in BullMQ yet for this row —
    // this is exactly the "wrote the row, crashed before enqueue" state.
    expect(await emailQueue.getJob(jobId)).toBeUndefined();

    const result = await reconcilePendingJobs();
    expect(result.found).toBe(1);
    expect(result.requeued).toBe(1);
    expect(result.fixedUp).toBe(0);

    const updated = await prisma.emailJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(updated.status).toBe("scheduled");
    expect(updated.bullJobId).toBe(jobId);

    const bullJob = await emailQueue.getJob(jobId);
    expect(bullJob).toBeDefined();
    await bullJob?.remove();
  });

  it("fixes up (rather than double-enqueues) a row whose BullMQ job already exists", async () => {
    const sender = await ensureTestSender();
    const batch = await prisma.batch.create({
      data: {
        subject: "Already-enqueued test",
        body: "body",
        startTime: new Date(),
        delayBetweenEmailsMs: 1000,
        senderId: sender.id,
      },
    });

    const jobId = randomUUID();
    await prisma.emailJob.create({
      data: {
        id: jobId,
        batchId: batch.id,
        senderId: sender.id,
        recipientEmail: "already-queued@example.test",
        sequence: 0,
        status: "pending", // simulates the crash happening AFTER addBulk, BEFORE the status flip
        scheduledAt: new Date(Date.now() + 60_000),
        bullJobId: null,
        idempotencyKey: `${batch.id}:already-queued@example.test`,
      },
    });

    await emailQueue.add(
      "send-email",
      { emailJobId: jobId, batchId: batch.id, senderId: sender.id, recipientEmail: "already-queued@example.test", sequence: 0, idempotencyKey: `${batch.id}:already-queued@example.test` },
      { jobId, delay: 60_000 }
    );

    const result = await reconcilePendingJobs();
    expect(result.found).toBe(1);
    expect(result.requeued).toBe(0);
    expect(result.fixedUp).toBe(1);

    const updated = await prisma.emailJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(updated.status).toBe("scheduled");

    const bullJob = await emailQueue.getJob(jobId);
    await bullJob?.remove();
  });

  it("is a no-op when there are no pending rows", async () => {
    const result = await reconcilePendingJobs();
    expect(result).toEqual({ found: 0, requeued: 0, fixedUp: 0 });
  });
});
