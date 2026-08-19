"use client";

import { useEffect } from "react";
import { CheckCircle2, X } from "lucide-react";

interface ToastProps {
  message: string;
  onDismiss: () => void;
  durationMs?: number;
}

export function Toast({ message, onDismiss, durationMs = 4000 }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [onDismiss, durationMs]);

  return (
    <div className="fixed bottom-6 right-6 z-50 flex animate-scale-in items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3 text-sm text-white shadow-premium-lg">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={2} />
      <span>{message}</span>
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        className="ml-1 rounded-full p-0.5 text-zinc-400 transition-colors hover:text-white"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
