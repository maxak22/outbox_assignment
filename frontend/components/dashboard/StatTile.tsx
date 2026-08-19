import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

interface StatTileProps {
  label: string;
  value: number;
  icon: LucideIcon;
  accent: "zinc" | "blue" | "emerald" | "rose";
}

const accentClasses: Record<StatTileProps["accent"], string> = {
  zinc: "bg-zinc-100 text-zinc-600",
  blue: "bg-blue-50 text-blue-600",
  emerald: "bg-emerald-50 text-emerald-600",
  rose: "bg-rose-50 text-rose-600",
};

export function StatTile({ label, value, icon: Icon, accent }: StatTileProps) {
  return (
    <div className="flex items-center gap-3.5 rounded-xl bg-white p-4 shadow-premium ring-1 ring-zinc-900/5">
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", accentClasses[accent])}>
        <Icon className="h-4 w-4" strokeWidth={2} />
      </div>
      <div>
        <p className="text-lg font-semibold leading-tight tracking-tight text-zinc-900">
          {value.toLocaleString()}
        </p>
        <p className="text-xs text-zinc-400">{label}</p>
      </div>
    </div>
  );
}
