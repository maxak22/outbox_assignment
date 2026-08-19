import { Router } from "express";
import { z } from "zod";
import { scheduleBatch, NoSenderConfiguredError } from "../services/scheduler.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const scheduleSchema = z
  .object({
    subject: z.string().trim().min(1, "subject is required"),
    body: z.string().trim().min(1, "body is required"),
    recipients: z.array(z.string()).optional(),
    recipientsText: z.string().optional(),
    startTime: z.string().min(1, "startTime is required"),
    delayBetweenEmailsMs: z.coerce.number().int().min(0),
    hourlyLimit: z.coerce.number().int().positive().optional(),
  })
  .refine((data) => (data.recipients?.length ?? 0) > 0 || (data.recipientsText?.trim().length ?? 0) > 0, {
    message: "Provide `recipients` (array) or `recipientsText` (newline/comma separated)",
    path: ["recipients"],
  });

/** Parses, validates, and dedupes recipients from either the array or raw-text field. */
function normalizeRecipients(recipients: string[] | undefined, recipientsText: string | undefined): string[] {
  const raw = [...(recipients ?? []), ...(recipientsText ? recipientsText.split(/[\n,;]+/) : [])];

  const seen = new Set<string>();
  for (const entry of raw) {
    const email = entry.trim().toLowerCase();
    if (email && EMAIL_REGEX.test(email)) seen.add(email);
  }
  return Array.from(seen);
}

export const scheduleRouter = Router();

scheduleRouter.post("/", async (req, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
  }

  const { subject, body, recipients, recipientsText, startTime, delayBetweenEmailsMs, hourlyLimit } = parsed.data;

  const startTimeDate = new Date(startTime);
  if (Number.isNaN(startTimeDate.getTime())) {
    return res.status(400).json({ error: "Invalid request", details: { startTime: "not a valid date" } });
  }

  const normalizedRecipients = normalizeRecipients(recipients, recipientsText);
  if (normalizedRecipients.length === 0) {
    return res.status(400).json({ error: "No valid recipient email addresses found" });
  }

  try {
    const result = await scheduleBatch({
      subject,
      body,
      recipients: normalizedRecipients,
      startTime: startTimeDate,
      delayBetweenEmailsMs,
      hourlyLimit,
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof NoSenderConfiguredError) {
      return res.status(503).json({ error: err.message });
    }
    throw err;
  }
});
