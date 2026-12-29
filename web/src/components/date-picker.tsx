"use client";

import * as React from "react";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-03" -> a local Date (no time-zone shift), or undefined */
function toDate(value: string): Date | undefined {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

/** local Date -> "2026-12-03" */
function toValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * shadcn date picker (button + calendar in a popover). The value is a "YYYY-MM-DD" string, like a
 * native date input's, so it drops in where one was. Shown as "3 Dec 2026".
 */
export function DatePicker({ id, value, onChange, disabled, placeholder = "Select date", className, min, max }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** first and last day that can be picked, "YYYY-MM-DD" */
  min?: string;
  max?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const date = toDate(value);
  const first = min ? toDate(min) : undefined;
  const last = max ? toDate(max) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" id={id} disabled={disabled}
          className={cn("w-full justify-start px-3 font-normal tabular-nums", !date && "text-muted-foreground", className)}>
          <CalendarIcon className="text-muted-foreground" />
          <span className="truncate">{date ? `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}` : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start" collisionPadding={12}>
        <Calendar
          mode="single"
          selected={date}
          defaultMonth={date}
          captionLayout="dropdown"
          disabled={[...(first ? [{ before: first }] : []), ...(last ? [{ after: last }] : [])]}
          startMonth={first}
          endMonth={last}
          onSelect={(d) => {
            onChange(d ? toValue(d) : "");
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
