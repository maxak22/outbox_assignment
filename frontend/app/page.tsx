import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { Send } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { SignInButton } from "@/components/dashboard/SignInButton";

export default async function HomePage() {
  const session = await getServerSession(authOptions);
  if (session) redirect("/dashboard");

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgb(124_92_246_/_0.14),transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-gradient-to-br from-brand-200/40 via-brand-100/20 to-transparent blur-3xl"
      />

      <div className="relative w-full max-w-sm">
        <div className="rounded-2xl bg-white/80 p-8 text-center shadow-premium-lg ring-1 ring-zinc-900/5 backdrop-blur-xl">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 shadow-premium">
            <Send className="h-5 w-5 text-white" strokeWidth={2} />
          </div>
          <h1 className="mt-5 text-lg font-semibold tracking-tight text-zinc-900">
            Email Job Scheduler
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            Schedule batch email sends and monitor delivery in real time.
          </p>
          <div className="mt-7">
            <SignInButton />
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-zinc-400">
          Sends are delivered via Ethereal — a fake SMTP service for testing.
        </p>
      </div>
    </main>
  );
}
