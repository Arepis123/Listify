"use client";

import { DatePicker } from "@/components/date-picker";
import { addDays, dayChoices, shopDayLabel, willRemind } from "@/lib/shop-day";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

function reminderNote(day: string): string {
  if (day && !willRemind(day, new Date())) return "No reminder is sent for this day: its morning has already started.";
  return "Everyone with notifications on is reminded at about 8 am that day.";
}

/**
 * Which day a list is for: one tap on a day in the coming week, or another one from the calendar.
 * Tapping the chosen one again clears it, like the store picker.
 */
export function ShopDayPicker({ value, onChange, id = "shop-day" }: {
  /** yyyy-mm-dd, or "" for no day */
  value: string;
  onChange: (day: string) => void;
  id?: string;
}) {
  const today = useToday();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
        {dayChoices(value, today).map((day) => {
          const on = day === value;
          return (
            <button key={day} type="button" aria-pressed={on} onClick={() => onChange(on ? "" : day)}
              className={cn("h-8 rounded-full border px-3 text-sm transition-colors",
                on ? "bg-primary text-primary-foreground border-primary" : "bg-background active:bg-muted")}>
              {shopDayLabel(day, today)}
            </button>
          );
        })}
      </div>
      {/* the day picked here joins the ones above */}
      <DatePicker id={id} value="" onChange={(day) => day && onChange(day)} min={today} max={addDays(today, 365)} placeholder="Another day" />
      <p className="text-muted-foreground text-xs">{reminderNote(value)}</p>
    </div>
  );
}
