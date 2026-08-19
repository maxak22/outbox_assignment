import type {
  EmailJob,
  EmailStats,
  PaginatedResponse,
  ScheduleEmailPayload,
  ScheduleEmailResponse,
} from "@/types";

// Same-origin — the browser calls this Next.js server's own proxy
// (app/api/backend/[...path]), which checks the session and forwards to
// the real backend server-side. The browser never talks to the Express
// API directly. See app/api/backend/[...path]/route.ts.
const API_URL = "/api/backend";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? `Request failed with status ${res.status}`);
  }

  return res.json() as Promise<T>;
}

export const api = {
  scheduleEmail(payload: ScheduleEmailPayload) {
    return request<ScheduleEmailResponse>("/api/schedule", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  getScheduledEmails(page = 1, pageSize = 10) {
    return request<PaginatedResponse<EmailJob>>(`/api/emails/scheduled?page=${page}&pageSize=${pageSize}`);
  },
  getSentEmails(page = 1, pageSize = 10) {
    return request<PaginatedResponse<EmailJob>>(`/api/emails/sent?page=${page}&pageSize=${pageSize}`);
  },
  health() {
    return request<{ status: string; db: boolean; redis: boolean }>("/api/health");
  },
  getStats() {
    return request<EmailStats>("/api/stats");
  },
};
