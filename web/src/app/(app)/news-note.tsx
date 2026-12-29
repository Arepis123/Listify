"use client";

import { Megaphone } from "lucide-react";
import { markNewsSeen } from "../actions";
import { Note } from "./note";

/** What's new, above the lists. Opening it or closing it puts it away, on all your devices. */
export function NewsNote({ date, summary }: { date: string; summary: string }) {
  return (
    <Note label="What's new" icon={Megaphone} href="/settings/guide/whats-new" title="What's new in Listify"
      closeLabel="Close what's new" onClose={() => markNewsSeen(date)}>
      {summary}
    </Note>
  );
}
