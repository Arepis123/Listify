// The free OCR server (Render) sleeps after 15 idle minutes and takes a minute or more to wake.
// These pings (fire-and-forget) start it early so it's ready when the receipt photo arrives.

let last = 0;

/** Nudge the OCR server awake. Repeated calls within 30 s are skipped. */
export function pingOcr(): void {
  if (Date.now() - last < 30_000) return;
  last = Date.now();
  fetch("/api/ocr/wake", { cache: "no-store" }).catch(() => {});
}

/**
 * Keep the OCR server awake while this screen is open: ping now, every 10 min while the app is
 * visible (it sleeps after 15), and whenever you come back to the app. Returns a cleanup function.
 */
export function keepOcrAwake(): () => void {
  const ping = () => { if (document.visibilityState === "visible") pingOcr(); };
  ping();
  const t = setInterval(ping, 10 * 60 * 1000);
  document.addEventListener("visibilitychange", ping);
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", ping); };
}
