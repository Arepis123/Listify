"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Lists", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { href: "/prices", label: "Prices", icon: "M3 12V4a1 1 0 011-1h8l9 9-9 9-9-9zM7.5 7.5h.01" },
  { href: "/settings", label: "Settings", icon: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M8 10v4M16 16v4" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="dock dock-md z-20 mx-auto max-w-xl border-base-300 bg-base-100/95 backdrop-blur">
      {TABS.map((t) => {
        const active = t.href === "/" ? path === "/" || path.startsWith("/lists") : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={active ? "dock-active text-primary" : "text-base-content/60"}>
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8}
              strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={t.icon} /></svg>
            <span className="dock-label">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
