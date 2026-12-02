"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, ListChecks, Settings, Tag } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Lists", Icon: ListChecks },
  { href: "/spending", label: "Spending", Icon: ChartColumn },
  { href: "/prices", label: "Prices", Icon: Tag },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[var(--nav-pad)] backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto grid h-[var(--nav-bar)] max-w-xl grid-cols-4">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? path === "/" || path.startsWith("/lists") : path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={cn("flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                active ? "text-foreground" : "text-muted-foreground")}>
              <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
