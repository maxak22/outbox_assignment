export type EmailJobStatus = "pending" | "scheduled" | "sent" | "failed";

export interface EmailJob {
  id: string;
  batchId: string;
  senderId: string;
  recipientEmail: string;
  sequence: number;
  status: EmailJobStatus;
  scheduledAt: string;
  sentAt: string | null;
  bullJobId: string | null;
  attempts: number;
  failureReason: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  batch: {
    subject: string;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ScheduleEmailPayload {
  subject: string;
  body: string;
  recipients: string[];
  startTime: string;
  delayBetweenEmailsMs: number;
  hourlyLimit?: number;
}

export interface ScheduleEmailResponse {
  batchId: string;
  totalRecipients: number;
}

export interface EmailStats {
  pending: number;
  scheduled: number;
  sent: number;
  failed: number;
}
