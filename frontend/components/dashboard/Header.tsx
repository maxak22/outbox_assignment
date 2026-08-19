"use client";

import Image from "next/image";
import { signOut } from "next-auth/react";
import { LogOut, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface HeaderUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export function Header({ user }: { user: HeaderUser | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/70 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900">
            <Send className="h-4 w-4 text-white" strokeWidth={2} />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-900">
            Email Job Scheduler
          </span>
        </div>

        <div className="flex items-center gap-3">
          {user?.image && (
            <Image
              src={user.image}
              alt={user.name ?? "User avatar"}
              width={32}
              height={32}
              className="rounded-full ring-2 ring-white shadow-sm"
            />
          )}
          <div className="hidden text-sm leading-tight sm:block">
            <p className="font-medium text-zinc-900">{user?.name}</p>
            <p className="text-zinc-400">{user?.email}</p>
          </div>
          <Button variant="secondary" onClick={() => signOut({ callbackUrl: "/" })}>
            <LogOut className="h-3.5 w-3.5" strokeWidth={2} />
            Log out
          </Button>
        </div>
      </div>
    </header>
  );
}
