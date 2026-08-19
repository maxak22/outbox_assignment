import type { ReactNode } from "react";
import { Loader2, Inbox } from "lucide-react";
import { cn } from "@/lib/cn";

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-white shadow-premium ring-1 ring-zinc-900/5">
      <table className={cn("min-w-full divide-y divide-zinc-100 text-sm", className)}>{children}</table>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return <thead className="bg-zinc-50/60">{children}</thead>;
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-zinc-100">{children}</tbody>;
}

export function TableRow({ children }: { children: ReactNode }) {
  return <tr className="transition-colors hover:bg-zinc-50/80">{children}</tr>;
}

export function Th({ children }: { children: ReactNode }) {
  return (
    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-400">
      {children}
    </th>
  );
}

export function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn("px-5 py-3.5 text-zinc-700", className)}>{children}</td>;
}

export function TableEmptyState({ colSpan, message }: { colSpan: number; message: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-16 text-center">
        <div className="flex flex-col items-center gap-2.5 text-zinc-400">
          <Inbox className="h-8 w-8 stroke-[1.5]" />
          <p className="text-sm">{message}</p>
        </div>
      </td>
    </tr>
  );
}

export function TableLoadingState({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-16 text-center">
        <div className="flex flex-col items-center gap-2.5 text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin stroke-[1.75]" />
          <p className="text-sm">Loading…</p>
        </div>
      </td>
    </tr>
  );
}
