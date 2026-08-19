import { env } from "./config/env.js";
import { startWorker } from "./queues/worker.js";

const worker = startWorker();

console.log(`[worker] started — concurrency=${env.WORKER_CONCURRENCY} minDelayMs=${env.MIN_DELAY_MS}`);

async function shutdown() {
  console.log("[worker] shutting down...");
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
