import { redis } from "../lib/redis.js";

const HOUR_MS = 60 * 60 * 1000;
const BUCKET_TTL_SECONDS = 2 * 60 * 60; // 2h — comfortably outlives the bucket it counts

/** "2026-08-19T14" — the fixed clock-hour bucket a Date falls into (UTC). */
export function getHourBucket(date: Date): string {
  return date.toISOString().slice(0, 13);
}

export function getNextHourBucket(bucket: string): string {
  return getHourBucket(new Date(hourBucketStart(bucket).getTime() + HOUR_MS));
}

/** Start-of-hour Date for a bucket string like "2026-08-19T14". */
export function hourBucketStart(bucket: string): Date {
  return new Date(`${bucket}:00:00.000Z`);
}

// Atomically checks BOTH the per-sender and global counters for the given
// hour bucket and, only if neither is at its limit, increments both. Doing
// this as a single Lua script (rather than separate GET/INCR calls) is what
// keeps it correct under WORKER_CONCURRENCY > 1 — two workers racing on the
// same bucket can't both read "9 of 10 used" and both proceed.
const CHECK_AND_RESERVE_SCRIPT = `
local senderKey = KEYS[1]
local globalKey = KEYS[2]
local senderLimit = tonumber(ARGV[1])
local globalLimit = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])

local senderCount = tonumber(redis.call('GET', senderKey) or '0')
local globalCount = tonumber(redis.call('GET', globalKey) or '0')

if senderCount >= senderLimit or globalCount >= globalLimit then
  return 0
end

redis.call('INCR', senderKey)
redis.call('EXPIRE', senderKey, ttl)
redis.call('INCR', globalKey)
redis.call('EXPIRE', globalKey, ttl)

return 1
`;

export interface ReserveSlotParams {
  senderId: string;
  hourBucket: string;
  senderLimit: number;
  globalLimit: number;
}

/** Returns true if a send slot was reserved for this sender in this hour bucket. */
export async function checkAndReserveHourlySlot(params: ReserveSlotParams): Promise<boolean> {
  const senderKey = `rate:${params.senderId}:${params.hourBucket}`;
  const globalKey = `rate:global:${params.hourBucket}`;

  const result = await redis.eval(
    CHECK_AND_RESERVE_SCRIPT,
    2,
    senderKey,
    globalKey,
    params.senderLimit,
    params.globalLimit,
    BUCKET_TTL_SECONDS
  );

  return result === 1;
}

// When a job gets bumped into a future hour bucket, this hands out
// sequential slots (0, 1, 2, ...) to jobs FROM THE SAME BATCH targeting that
// bucket, in the order they arrive here. Since BullMQ surfaces delayed jobs
// to the worker in scheduledAt order, arrival order at this point tracks the
// batch's original `sequence` closely enough to preserve relative send
// order without needing a global lock across the whole batch.
export async function claimResequenceSlot(batchId: string, targetHourBucket: string): Promise<number> {
  const key = `reseq:${batchId}:${targetHourBucket}`;
  const slot = await redis.incr(key);
  await redis.expire(key, BUCKET_TTL_SECONDS);
  return slot - 1; // 0-based
}
