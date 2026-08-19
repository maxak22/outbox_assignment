import { Queue, type JobsOptions } from "bullmq";
import { createRedisConnection } from "../lib/redis.js";

export const EMAIL_QUEUE_NAME = "email-send";
export const SEND_EMAIL_JOB_NAME = "send-email";

export const emailQueue = new Queue(EMAIL_QUEUE_NAME, {
  connection: createRedisConnection(),
});

// Retries cover transient SMTP failures. Rate-limit bumps (see worker.ts)
// are NOT failures and don't consume these attempts — they complete the
// current job and enqueue a fresh one for later.
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
  removeOnComplete: { age: 3600, count: 5000 },
  removeOnFail: { age: 86400 },
};
