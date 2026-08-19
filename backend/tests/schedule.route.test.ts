import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { env } from "../src/config/env.js";
import { resetDb, ensureTestSender } from "./helpers.js";

const authHeader = { "x-internal-api-key": env.INTERNAL_API_KEY };

describe("POST /api/schedule", () => {
  beforeEach(resetDb);

  it("rejects requests without the internal API key", async () => {
    const res = await request(app).post("/api/schedule").send({});
    expect(res.status).toBe(401);
  });

  it("returns 503 when no Sender is configured", async () => {
    await prisma.sender.deleteMany();
    const res = await request(app)
      .post("/api/schedule")
      .set(authHeader)
      .send({
        subject: "s",
        body: "b",
        recipients: ["a@example.test"],
        startTime: new Date(Date.now() + 60_000).toISOString(),
        delayBetweenEmailsMs: 100,
      });
    expect(res.status).toBe(503);
  });

  it("rejects a payload with no recipients", async () => {
    await ensureTestSender();
    const res = await request(app)
      .post("/api/schedule")
      .set(authHeader)
      .send({ subject: "s", body: "b", startTime: new Date().toISOString(), delayBetweenEmailsMs: 100 });
    expect(res.status).toBe(400);
  });

  it("creates one scheduled EmailJob row per (deduped) recipient, spaced by delayBetweenEmailsMs", async () => {
    await ensureTestSender();
    const startTime = new Date(Date.now() + 60_000).toISOString();

    const res = await request(app)
      .post("/api/schedule")
      .set(authHeader)
      .send({
        subject: "Hello",
        body: "World",
        recipients: ["a@example.test", "b@example.test", "A@Example.test"], // case-insensitive dupe of a@
        startTime,
        delayBetweenEmailsMs: 1000,
      });

    expect(res.status).toBe(201);
    expect(res.body.totalRecipients).toBe(2);

    const rows = await prisma.emailJob.findMany({
      where: { batchId: res.body.batchId },
      orderBy: { sequence: "asc" },
    });

    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === "scheduled")).toBe(true);
    expect(rows.every((r) => r.bullJobId === r.id)).toBe(true);
    expect(rows[1]!.scheduledAt.getTime() - rows[0]!.scheduledAt.getTime()).toBe(1000);
  });

  it("accepts raw recipientsText as an alternative to the recipients array", async () => {
    await ensureTestSender();
    const res = await request(app)
      .post("/api/schedule")
      .set(authHeader)
      .send({
        subject: "CSV test",
        body: "body",
        recipientsText: "one@example.test\ntwo@example.test\nnot-an-email\n",
        startTime: new Date(Date.now() + 60_000).toISOString(),
        delayBetweenEmailsMs: 500,
      });

    expect(res.status).toBe(201);
    expect(res.body.totalRecipients).toBe(2); // "not-an-email" filtered out
  });
});
