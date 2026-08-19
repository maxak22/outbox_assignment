"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDateTime, formatRelativeTime } from "@/lib/format";
import type { EmailJob } from "@/types";
import { Table, TableHead, TableBody, TableRow, Th, Td, TableEmptyState, TableLoadingState } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/dashboard/Pagination";

const PAGE_SIZE = 10;
const POLL_INTERVAL_MS = 5000;

export function ScheduledTable({ refreshSignal }: { refreshSignal: number }) {
  const [jobs, setJobs] = useState<EmailJob[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getScheduledEmails(page, PAGE_SIZE);
      setJobs(res.data);
      setTotal(res.total);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scheduled emails");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load, refreshSignal]);

  // Polls so bumped-to-next-hour jobs and worker progress show up without a manual refresh.
  useEffect(() => {
    const interval = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-3">
      {error && <p className="text-sm font-medium text-rose-600">{error}</p>}
      <Table>
        <TableHead>
          <TableRow>
            <Th>Recipient</Th>
            <Th>Subject</Th>
            <Th>Scheduled time</Th>
            <Th>Status</Th>
          </TableRow>
        </TableHead>
        <TableBody>
          {loading ? (
            <TableLoadingState colSpan={4} />
          ) : jobs.length === 0 ? (
            <TableEmptyState colSpan={4} message="No scheduled emails yet. Compose one to get started." />
          ) : (
            jobs.map((job) => (
              <TableRow key={job.id}>
                <Td className="font-medium text-zinc-900">{job.recipientEmail}</Td>
                <Td>{job.batch.subject}</Td>
                <Td>
                  <span>{formatDateTime(job.scheduledAt)}</span>
                  <span className="ml-1.5 text-xs text-zinc-400">
                    ({formatRelativeTime(job.scheduledAt)})
                  </span>
                </Td>
                <Td>
                  <Badge status={job.status} />
                </Td>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
