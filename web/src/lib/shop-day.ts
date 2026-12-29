// The day a list is for. Days are yyyy-mm-dd in Malaysian time, like the rest of the app.
import { localDate } from "./spending";

/** When the reminder goes out (the morning run in vercel.json), Malaysian time */
const REMINDER_HOUR = 8;

const utc = (day: string) => new Date(`${day}T00:00:00Z`);

export function isDay(s: string): boolean {
  return /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(utc(s).getTime()) && utc(s).toISOString().slice(0, 10) === s;
}

export function addDays(day: string, n: number): string {
  return new Date(utc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

const part = (day: string, o: Intl.DateTimeFormatOptions) => utc(day).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** "2 Jan" */
export const dayMonth = (day: string) => `${part(day, { day: "numeric" })} ${part(day, { month: "short" })}`;

/** "Today", "Tomorrow" or "Sat 2 Jan" */
export function shopDayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  return `${part(day, { weekday: "short" })} ${dayMonth(day)}`;
}

/** In a sentence: "Planned for tomorrow", "Planned for Sat 2 Jan" */
export function plannedFor(day: string, today: string): string {
  const label = shopDayLabel(day, today);
  return `Planned for ${label === "Today" || label === "Tomorrow" ? label.toLowerCase() : label}`;
}

/** The days offered as one tap: a week from today, and the chosen one when it's another. */
export function dayChoices(chosen: string, today: string): string[] {
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return !chosen || week.includes(chosen) ? week : [...week, chosen].sort();
}

/** Whether a reminder is still to come when this day is picked now (the database decides the same). */
export function willRemind(day: string, now: Date): boolean {
  const today = localDate(now.toISOString());
  return day > today || (day === today && (now.getUTCHours() + 8) % 24 < REMINDER_HOUR);
}

/** Lists being planned: the ones with a day first, soonest on top; the rest keep their order. */
export function bySoonest(a: { shop_on: string | null }, b: { shop_on: string | null }): number {
  if (!a.shop_on || !b.shop_on) return Number(!a.shop_on) - Number(!b.shop_on);
  return a.shop_on.localeCompare(b.shop_on);
}
