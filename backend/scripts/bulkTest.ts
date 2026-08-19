/**
 * Demonstrates rate-limit rescheduling at scale: posts one batch with 1000+
 * recipients, packed tightly enough that they'd all naturally land in the
 * SAME clock-hour bucket, against a deliberately low hourlyLimit. Then
 * watches GET /api/emails/{scheduled,sent} over time as the worker actually
 * processes the queue (throttled to one job per MIN_DELAY_MS) so you can
 * see jobs beyond the hourly cap get bumped into future hour buckets in
 * real time, instead of just inspecting the naive initial schedule.
 *
 * Requires the API server AND the worker to both be running.
 *
 * Usage:
 *   npm run bulk-test --workspace backend
 *   RECIPIENT_COUNT=1500 HOURLY_LIMIT=100 WATCH_SECONDS=120 npm run bulk-test --workspace backend
 */

import { env } from "../src/config/env.js";

const API_URL = process.env.API_URL ?? "http://localhost:4000";
const AUTH_HEADERS = { "x-internal-api-key": env.INTERNAL_API_KEY };
const RECIPIENT_COUNT = Number(process.env.RECIPIENT_COUNT ?? 1200);
const HOURLY_LIMIT = Number(process.env.HOURLY_LIMIT ?? 50);
const DELAY_BETWEEN_EMAILS_MS = Number(process.env.DELAY_MS ?? 100);
const START_IN_SECONDS = Number(process.env.START_IN_SECONDS ?? 5);
const WATCH_SECONDS = Number(process.env.WATCH_SECONDS ?? 90);
const POLL_INTERVAL_SECONDS = 5;

function makeRecipients(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `recipient${i}@example.test`);
}

interface EmailJobRow {
  batchId: string;
  status: string;
  scheduledAt: string;
}

async function fetchAllForBatch(path: string, batchId: string): Promise<EmailJobRow[]> {
  const rows: EmailJobRow[] = [];
  let page = 1;
  const pageSize = 100;

  for (;;) {
    const res = await fetch(`${API_URL}${path}?page=${page}&pageSize=${pageSize}`, { headers: AUTH_HEADERS });
    const body = (await res.json()) as { data: EmailJobRow[]; total: number };
    rows.push(...body.data.filter((r) => r.batchId === batchId));
    if (page * pageSize >= body.total) break;
    page++;
  }

  return rows;
}

function printSnapshot(rows: EmailJobRow[], elapsedSeconds: number) {
  const sent = rows.filter((r) => r.status === "sent").length;
  const failed = rows.filter((r) => r.status === "failed").length;
  const outstanding = rows.filter((r) => r.status === "pending" || r.status === "scheduled");

  const buckets = new Map<string, number>();
  for (const row of outstanding) {
    const bucket = row.scheduledAt.slice(0, 13); // "2026-08-19T14"
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
  }
  const sortedBuckets = Array.from(buckets.entries()).sort(([a], [b]) => a.localeCompare(b));

  console.log(`\n[t+${elapsedSeconds}s] sent=${sent} failed=${failed} outstanding=${outstanding.length}`);
  if (sortedBuckets.length > 0) {
    console.log("  Outstanding jobs by target hour bucket (later buckets = rate-limit bumped forward):");
    for (const [bucket, count] of sortedBuckets) {
      console.log(`    ${bucket}:00  ${"#".repeat(Math.ceil(count / 10))} ${count}`);
    }
  }
}

async function main() {
  const recipients = makeRecipients(RECIPIENT_COUNT);
  const startTime = new Date(Date.now() + START_IN_SECONDS * 1000).toISOString();

  console.log(
    `Scheduling ${recipients.length} recipients | hourlyLimit=${HOURLY_LIMIT} delayBetweenEmailsMs=${DELAY_BETWEEN_EMAILS_MS} startTime=${startTime}`
  );
  console.log(
    `Naive (no rate limit) scheduling packs all of these within ~${(
      (recipients.length * DELAY_BETWEEN_EMAILS_MS) /
      1000
    ).toFixed(0)}s of the start time — i.e. one hour bucket. hourlyLimit=${HOURLY_LIMIT} means only the first ${HOURLY_LIMIT} of those actually send in that hour; the rest should get bumped forward.\n`
  );

  const res = await fetch(`${API_URL}/api/schedule`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...AUTH_HEADERS },
    body: JSON.stringify({
      subject: "Bulk rate-limit demo",
      body: "This is a load test of the scheduler's hourly rate limiting.",
      recipients,
      startTime,
      delayBetweenEmailsMs: DELAY_BETWEEN_EMAILS_MS,
      hourlyLimit: HOURLY_LIMIT,
    }),
  });

  if (!res.ok) {
    console.error(`POST /api/schedule failed: ${res.status} ${res.statusText}`);
    console.error(await res.text());
    process.exit(1);
  }

  const created = (await res.json()) as { batchId: string; totalRecipients: number };
  console.log(`Created batch ${created.batchId} with ${created.totalRecipients} EmailJob rows.`);
  console.log(`Watching for ${WATCH_SECONDS}s (polling every ${POLL_INTERVAL_SECONDS}s)... make sure the worker (npm run dev:worker) is running.`);

  const deadline = Date.now() + WATCH_SECONDS * 1000;
  const startedAt = Date.now();

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_SECONDS * 1000));
    const rows = await fetchAllForBatch("/api/emails/scheduled", created.batchId);
    const sentRows = await fetchAllForBatch("/api/emails/sent", created.batchId);
    printSnapshot([...rows, ...sentRows], Math.round((Date.now() - startedAt) / 1000));
  }

  console.log(
    "\nWatch window ended. The worker (throttled to ~1 email per MIN_DELAY_MS, see backend/.env) will keep draining the rest of this batch in the background."
  );
  console.log(
    `Keep checking progress with: curl "${API_URL}/api/emails/scheduled?pageSize=100" and curl "${API_URL}/api/emails/sent?pageSize=100"`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
