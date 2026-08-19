import { cn } from "@/lib/cn";
import type { EmailJobStatus } from "@/types";

const statusStyles: Record<EmailJobStatus, { pill: string; dot: string }> = {
  pending: { pill: "bg-zinc-100 text-zinc-600", dot: "bg-zinc-400" },
  scheduled: { pill: "bg-blue-50 text-blue-700", dot: "bg-blue-500" },
  sent: { pill: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  failed: { pill: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
};

export function Badge({ status }: { status: EmailJobStatus }) {
  const styles = statusStyles[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium capitalize",
        styles.pill
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} />
      {status}
    </span>
  );
}
