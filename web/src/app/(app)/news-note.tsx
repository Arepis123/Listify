"use client";

import { useState } from "react";
import Link from "next/link";
import { Megaphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markNewsSeen } from "../actions";

/** What's new, above the lists. Opening it or closing it puts it away, on all your devices. */
export function NewsNote({ date, summary }: { date: string; summary: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside aria-label="What's new" className="bg-muted/50 mb-5 flex items-center rounded-xl border pr-1.5">
      <Link href="/settings/guide/whats-new" className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <Megaphone className="text-muted-foreground size-5 shrink-0" />
        <span className="min-w-0">
          <span className="block font-medium">What&apos;s new in Listify</span>
          <span className="text-muted-foreground block text-sm">{summary}</span>
        </span>
      </Link>
      <Button variant="ghost" size="icon" className="text-muted-foreground shrink-0" aria-label="Close what's new"
        onClick={() => {
          setOpen(false);
          markNewsSeen(date).catch(() => {}); // no signal: it's shown again next time
        }}>
        <X />
      </Button>
    </aside>
  );
}
