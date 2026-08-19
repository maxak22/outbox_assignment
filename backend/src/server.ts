import { app } from "./app.js";
import { env } from "./config/env.js";
import { reconcilePendingJobs } from "./services/reconciliation.js";
import { prisma } from "./lib/prisma.js";
import { redis } from "./lib/redis.js";
import { emailQueue } from "./queues/emailQueue.js";

async function main() {
  const { found, requeued, fixedUp } = await reconcilePendingJobs();
  if (found > 0) {
    console.log(
      `[reconciliation] found ${found} pending EmailJob row(s) on boot — requeued ${requeued}, fixed up ${fixedUp}`
    );
  } else {
    console.log("[reconciliation] no orphaned pending jobs found");
  }

  const server = app.listen(env.PORT, () => {
    console.log(`[server] listening on http://localhost:${env.PORT}`);
  });

  async function shutdown(signal: string) {
    console.log(`[server] received ${signal}, shutting down...`);
    server.close(async () => {
      await Promise.all([prisma.$disconnect(), redis.quit(), emailQueue.close()]);
      process.exit(0);
    });
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[server] failed to start:", err);
  process.exit(1);
});
