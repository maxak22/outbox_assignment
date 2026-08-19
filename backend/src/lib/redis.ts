// Named import, not default — under this project's "module": "NodeNext",
// ioredis's default export resolves to a namespace rather than the class
// type, which breaks `: IORedis` type annotations. `Redis` is the same
// class exported by name and works correctly as both value and type.
import { Redis } from "ioredis";
import { env } from "../config/env.js";

// BullMQ requires `maxRetriesPerRequest: null` on any connection it manages
// (Queue, Worker, QueueEvents) so it can implement its own blocking-command
// retry/backoff strategy instead of ioredis's.
export function createRedisConnection(): Redis {
  return new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
  });
}

// Shared connection for plain, non-blocking commands (rate-limit counters
// via Lua/INCR/EXPIRE). Cheap to reuse — these calls never block.
export const redis = createRedisConnection();
