import { describe, it, expect, afterAll } from "vitest";
import {
  getHourBucket,
  getNextHourBucket,
  hourBucketStart,
  checkAndReserveHourlySlot,
  claimResequenceSlot,
} from "../src/services/rateLimiter.js";
import { redis } from "../src/lib/redis.js";

describe("hour bucket helpers", () => {
  it("formats a Date into a YYYY-MM-DDTHH bucket string", () => {
    expect(getHourBucket(new Date("2026-08-19T14:37:00.000Z"))).toBe("2026-08-19T14");
  });

  it("computes the next hour bucket, rolling over day boundaries", () => {
    expect(getNextHourBucket("2026-08-19T14")).toBe("2026-08-19T15");
    expect(getNextHourBucket("2026-08-19T23")).toBe("2026-08-20T00");
  });

  it("resolves a bucket string back to its start-of-hour Date", () => {
    expect(hourBucketStart("2026-08-19T14").toISOString()).toBe("2026-08-19T14:00:00.000Z");
  });
});

describe("checkAndReserveHourlySlot", () => {
  // Far-future buckets guaranteed unused by anything else.
  const bucket = "2099-01-01T00";
  const bucket2 = "2099-01-01T01";

  afterAll(async () => {
    await redis.del(`rate:sender-a:${bucket}`, `rate:global:${bucket}`, `rate:sender-b:${bucket2}`, `rate:sender-c:${bucket2}`, `rate:global:${bucket2}`);
  });

  it("allows sends up to the sender limit, then denies — without incrementing further", async () => {
    for (let i = 0; i < 3; i++) {
      expect(
        await checkAndReserveHourlySlot({ senderId: "sender-a", hourBucket: bucket, senderLimit: 3, globalLimit: 100 })
      ).toBe(true);
    }
    expect(
      await checkAndReserveHourlySlot({ senderId: "sender-a", hourBucket: bucket, senderLimit: 3, globalLimit: 100 })
    ).toBe(false);

    // Denied attempt must not have incremented the counter further.
    expect(await redis.get(`rate:sender-a:${bucket}`)).toBe("3");
  });

  it("denies once the global cap is hit even though the sender has room left", async () => {
    expect(
      await checkAndReserveHourlySlot({ senderId: "sender-b", hourBucket: bucket2, senderLimit: 100, globalLimit: 2 })
    ).toBe(true);
    expect(
      await checkAndReserveHourlySlot({ senderId: "sender-b", hourBucket: bucket2, senderLimit: 100, globalLimit: 2 })
    ).toBe(true);
    // Different sender, same global bucket — global cap (2) is already used up.
    expect(
      await checkAndReserveHourlySlot({ senderId: "sender-c", hourBucket: bucket2, senderLimit: 100, globalLimit: 2 })
    ).toBe(false);
  });
});

describe("claimResequenceSlot", () => {
  it("hands out sequential 0-based slots per batch+targetHour", async () => {
    const batchId = "test-batch-resequence";
    const bucket = "2099-02-01T00";
    try {
      const slots = [];
      for (let i = 0; i < 4; i++) slots.push(await claimResequenceSlot(batchId, bucket));
      expect(slots).toEqual([0, 1, 2, 3]);
    } finally {
      await redis.del(`reseq:${batchId}:${bucket}`);
    }
  });

  it("keeps separate counters per batch, even for the same target hour", async () => {
    const bucket = "2099-02-01T01";
    try {
      expect(await claimResequenceSlot("batch-x", bucket)).toBe(0);
      expect(await claimResequenceSlot("batch-y", bucket)).toBe(0);
      expect(await claimResequenceSlot("batch-x", bucket)).toBe(1);
    } finally {
      await redis.del(`reseq:batch-x:${bucket}`, `reseq:batch-y:${bucket}`);
    }
  });
});
