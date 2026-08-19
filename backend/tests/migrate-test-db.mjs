import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// override:true — importing @prisma/client below has its own side effect of
// auto-loading backend/.env (the dev one), which would otherwise win since
// dotenv skips already-set vars by default.
config({ path: path.resolve(__dirname, "../.env.test"), override: true });

const testUrl = new URL(process.env.DATABASE_URL);
const dbName = testUrl.pathname.replace(/^\//, "");
const adminUrl = new URL(testUrl.toString());
adminUrl.pathname = "/postgres";

const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
try {
  await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  console.log(`Created test database "${dbName}".`);
} catch (err) {
  if (err instanceof Error && err.message.includes("already exists")) {
    console.log(`Test database "${dbName}" already exists — reusing it.`);
  } else {
    throw err;
  }
} finally {
  await admin.$disconnect();
}

execSync("npx prisma migrate deploy", {
  stdio: "inherit",
  cwd: path.resolve(__dirname, ".."),
  env: process.env,
});
