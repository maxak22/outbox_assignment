"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Clock, Plus, Send, XCircle } from "lucide-react";
import { Header } from "@/components/dashboard/Header";
import { ComposeModal } from "@/components/dashboard/ComposeModal";
import { ScheduledTable } from "@/components/dashboard/ScheduledTable";
import { SentTable } from "@/components/dashboard/SentTable";
import { StatTile } from "@/components/dashboard/StatTile";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import type { EmailStats } from "@/types";
import { cn } from "@/lib/cn";

type Tab = "scheduled" | "sent";

const POLL_INTERVAL_MS = 5000;

interface DashboardUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export function DashboardClient({ user }: { user: DashboardUser | null }) {
  const [tab, setTab] = useState<Tab>("scheduled");
  const [composeOpen, setComposeOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [stats, setStats] = useState<EmailStats | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function handleScheduled(totalRecipients: number) {
    setRefreshSignal((s) => s + 1);
    setToast(`Scheduled ${totalRecipients} email${totalRecipients === 1 ? "" : "s"}`);
  }

  const loadStats = useCallback(async () => {
    try {
      setStats(await api.getStats());
    } catch {
      // Non-critical — stat tiles just stay at their last known values.
    }
  }, []);

  useEffect(() => {
    loadStats();
    const interval = setInterval(loadStats, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [loadStats, refreshSignal]);

  return (
    <div className="min-h-screen bg-zinc-50">
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile
            label="Awaiting delivery"
            value={(stats?.pending ?? 0) + (stats?.scheduled ?? 0)}
            icon={Clock}
            accent="blue"
          />
          <StatTile label="Delivered" value={stats?.sent ?? 0} icon={Send} accent="emerald" />
          <StatTile label="Failed" value={stats?.failed ?? 0} icon={XCircle} accent="rose" />
        </div>

        <div className="mb-6 flex items-center justify-between">
          <div className="flex gap-1 rounded-lg bg-zinc-100 p-1">
            <TabButton active={tab === "scheduled"} onClick={() => setTab("scheduled")}>
              Scheduled Emails
            </TabButton>
            <TabButton active={tab === "sent"} onClick={() => setTab("sent")}>
              Sent Emails
            </TabButton>
          </div>
          <Button onClick={() => setComposeOpen(true)}>
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            Compose New Email
          </Button>
        </div>

        {tab === "scheduled" ? (
          <ScheduledTable refreshSignal={refreshSignal} />
        ) : (
          <SentTable refreshSignal={refreshSignal} />
        )}
      </main>

      <ComposeModal open={composeOpen} onClose={() => setComposeOpen(false)} onScheduled={handleScheduled} />

      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-md px-4 py-1.5 text-sm font-medium transition-all duration-150",
        active ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
      )}
    >
      {children}
    </button>
  );
}
