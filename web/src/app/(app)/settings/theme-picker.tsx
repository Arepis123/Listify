"use client";

import { useState } from "react";
import { THEME_COOKIE, THEMES, type ThemePref } from "@/lib/theme";

const OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Apply instantly; the cookie lets the server render the right theme next time (no flash). */
function applyTheme(v: ThemePref) {
  const root = document.documentElement;
  if (v === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", THEMES[v]);
  document.cookie = `${THEME_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  const dark = v === "dark" || (v === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#1a201b" : "#ffffff"));
}

export function ThemePicker({ initial }: { initial: ThemePref }) {
  const [pref, setPref] = useState(initial);

  function choose(v: ThemePref) {
    setPref(v);
    applyTheme(v);
  }

  return (
    <div role="radiogroup" className="join grid w-full grid-cols-3">
      {OPTIONS.map((o) => (
        <input key={o.value} type="radio" name="theme" aria-label={o.label}
          className="btn join-item" checked={pref === o.value} onChange={() => choose(o.value)} />
      ))}
    </div>
  );
}
