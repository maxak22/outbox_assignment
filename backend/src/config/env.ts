import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),

  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_ORIGIN: z.string().default("http://localhost:3000"),

  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  MIN_DELAY_MS: z.coerce.number().int().nonnegative().default(1000),

  MAX_EMAILS_PER_HOUR: z.coerce.number().int().positive().default(500),
  MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().positive().default(200),

  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),

  // Shared secret with the frontend's Next.js server (app/api/backend/[...path]).
  // The browser never talks to this API directly — every request is proxied
  // through the Next.js server, which checks the NextAuth session first and
  // then attaches this key. Requests without it are rejected outright.
  INTERNAL_API_KEY: z.string().min(16, "INTERNAL_API_KEY must be set (run: openssl rand -hex 32)"),

  ETHEREAL_USER: z.string().optional().default(""),
  ETHEREAL_PASS: z.string().optional().default(""),

  SESSION_SECRET: z.string().default("dev-secret"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;
