"use client";

import { shopDayLabel } from "@/lib/shop-day";
import { useToday } from "@/lib/use-today";

/** "Today", "Tomorrow" or "Sat 2 Jan" on the Lists page. */
export function ShopDay({ day, today }: { day: string; today: string }) {
  const now = useToday(today);
  return <span className={day === now ? "text-foreground font-medium" : undefined}>{shopDayLabel(day, now)}</span>;
}
