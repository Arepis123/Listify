"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ThemePref } from "@/lib/theme";
import { startBotCheck, type BotCheck as Check } from "@/lib/turnstile";

/** Not set (as in local development): no check, and nothing is loaded from Cloudflare. */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export type BotCheckHandle = Pick<Check, "token" | "reset">;

/** Cloudflare Turnstile for a form (see lib/turnstile.ts). Takes no space unless there's a box to tick. */
export function BotCheck({ ref, theme }: { ref: React.Ref<BotCheckHandle>; theme: ThemePref }) {
  const box = useRef<HTMLDivElement>(null);
  const check = useRef<Check>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    const started = startBotCheck({
      box: box.current, sitekey: SITE_KEY, theme: theme === "system" ? "auto" : theme, onAsk: setAsking,
    });
    check.current = started;
    return () => {
      started.stop();
      check.current = null;
    };
  }, [theme]);

  useImperativeHandle(ref, () => ({
    token: async () => check.current?.token(),
    reset: () => check.current?.reset(),
  }), []);

  return SITE_KEY ? <div ref={box} className={asking ? "mb-4" : undefined} /> : null;
}
