"use client";

import { useEffect } from "react";
import { ChartColumn } from "lucide-react";
import { markMonthSeen } from "../actions";
import { Note } from "./note";

/**
 * What last month came to, above the lists in the first week of a month. Closing it, or seeing
 * that month on Spending, puts it away on all your devices.
 */
export function MonthNote({ householdId, month, title, compared }: {
  householdId: string; month: string; title: string; compared: string | null;
}) {
  return (
    <Note label="Last month" icon={ChartColumn} href={`/spending?m=${month}`} title={title}
      closeLabel="Close last month's summary" onClose={() => markMonthSeen(month, householdId)}>
      {compared ?? "Tap to see where it went."}
    </Note>
  );
}

/** On the Spending page of that month: the note has done its job, also for whoever came from the notification. */
export function MonthSeen({ householdId, month }: { householdId: string; month: string }) {
  useEffect(() => { markMonthSeen(month, householdId).catch(() => {}); }, [month, householdId]);
  return null;
}
