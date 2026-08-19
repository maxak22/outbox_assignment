export type EmailJobStatus = "pending" | "scheduled" | "sent" | "failed";

// Payload carried on the BullMQ job. Kept small and DB-row-derived so the
// worker never has to trust queue data over Postgres for anything that
// matters for correctness (status, idempotency) — it always re-reads the
// EmailJob row before acting.
export interface EmailJobQueuePayload {
  emailJobId: string;
  batchId: string;
  senderId: string;
  recipientEmail: string;
  sequence: number;
  idempotencyKey: string;
}

export interface ScheduleRequestBody {
  subject: string;
  body: string;
  recipients?: string[];
  recipientsText?: string;
  startTime: string;
  delayBetweenEmailsMs: number;
  hourlyLimit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}
