import { app } from "./app.js";
import { env } from "./config/env.js";
import { reconcilePendingJobs } from "./services/reconciliation.js";
import { prisma } from "./lib/prisma.js";
import { redis } from "./lib/redis.js";
import { emailQueue } from "./queues/emailQueue.js";
import { startWorker } from "./queues/worker.js";

/**
 * Runs the API and the BullMQ worker in a single process.
 *
 * This exists for free-tier hosting only (e.g. Render's free plan has no
 * background-worker service type at all — only a web service). Everywhere
 * else (local dev, docker-compose, any paid host) server.ts and worker.ts
 * stay two independent processes, which is the architecturally correct
 * setup: the worker can be scaled/restarted/crash-isolated separately from
 * the API. This file trades that isolation away specifically to fit one
 * free web service.
 */
async function main() {
  const { found, requeued, fixedUp } = await reconcilePendingJobs();
  if (found > 0) {
    console.log(
      `[reconciliation] found ${found} pending EmailJob row(s) on boot — requeued ${requeued}, fixed up ${fixedUp}`
    );
  } else {
    console.log("[reconciliation] no orphaned pending jobs found");
  }

  const worker = startWorker();
  console.log(`[worker] started — concurrency=${env.WORKER_CONCURRENCY} minDelayMs=${env.MIN_DELAY_MS}`);

  const server = app.listen(env.PORT, () => {
    console.log(`[server] listening on http://localhost:${env.PORT}`);
  });

  async function shutdown(signal: string) {
    console.log(`[server] received ${signal}, shutting down...`);
    server.close(async () => {
      await worker.close();
      await Promise.all([prisma.$disconnect(), redis.quit(), emailQueue.close()]);
      process.exit(0);
    });
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[combined] failed to start:", err);
  process.exit(1);
});
