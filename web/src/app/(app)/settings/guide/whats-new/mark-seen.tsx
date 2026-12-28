"use client";

import { useEffect } from "react";
import { markNewsSeen } from "../../../../actions";

/** Opening the page is seeing it: the note on the Lists page goes away. */
export function MarkSeen({ date }: { date: string }) {
  useEffect(() => { markNewsSeen(date).catch(() => {}); }, [date]);
  return null;
}
