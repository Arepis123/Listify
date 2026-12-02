"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BAR_COLORS, THEME_COOKIE, parseTheme, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

/** Apply instantly; the cookie lets the server render the right theme next time (no flash). */
function applyTheme(v: ThemePref) {
  document.documentElement.setAttribute("data-theme", v);
  document.cookie = `${THEME_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  const dark = v === "dark" || (v === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", dark ? BAR_COLORS.dark : BAR_COLORS.light));
}

/**
 * System / Light / Dark switch.
 * Default: three labelled options (Settings). `compact`: one icon button that
 * cycles System → Light → Dark on each tap and shows the current mode.
 */
export function ThemePicker({ initial, compact = false, className }: { initial: ThemePref; compact?: boolean; className?: string }) {
  const router = useRouter();
  const [pref, setPref] = useState(initial);

  function choose(next: ThemePref) {
    setPref(next);
    applyTheme(next);
    router.refresh(); // re-render server parts (toasts) with the new theme
  }

  if (compact) {
    const i = OPTIONS.findIndex((o) => o.value === pref);
    const current = OPTIONS[i];
    const next = OPTIONS[(i + 1) % OPTIONS.length];
    return (
      <Button type="button" variant="outline" size="icon" className={cn("bg-background", className)}
        onClick={() => choose(next.value)}
        aria-label={`Theme: ${current.label}. Switch to ${next.label}`} title={`Theme: ${current.label}`}>
        <current.Icon />
      </Button>
    );
  }

  return (
    <ToggleGroup type="single" variant="outline" value={pref} className={cn("w-full", className)}
      onValueChange={(v) => { if (v) choose(parseTheme(v)); /* keep one selected */ }}>
      {OPTIONS.map(({ value, label, Icon }) => (
        <ToggleGroupItem key={value} value={value} className="flex-1" aria-label={label}>
          <Icon /> {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
