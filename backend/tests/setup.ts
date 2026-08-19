import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { afterAll } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// override:true because src/config/env.ts also runs `dotenv/config` (which
// loads backend/.env) as soon as anything imports it — this must win.
config({ path: path.resolve(__dirname, "../.env.test"), override: true });

afterAll(async () => {
  const { prisma } = await import("../src/lib/prisma.js");
  const { redis } = await import("../src/lib/redis.js");
  const { emailQueue } = await import("../src/queues/emailQueue.js");
  await emailQueue.close();
  await redis.quit();
  await prisma.$disconnect();
});
