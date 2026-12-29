"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { type LucideIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Something to know, above the lists: tap it to open the page about it, or close it. */
export function Note({ label, icon: Icon, href, title, children, closeLabel, onClose }: {
  label: string; icon: LucideIcon; href: string; title: string; children: ReactNode;
  closeLabel: string;
  /** remembers that it was closed; without signal it's shown again next time */
  onClose: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside aria-label={label} className="bg-muted/50 mb-5 flex items-center rounded-xl border pr-1.5 [&+aside]:-mt-3">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <Icon className="text-muted-foreground size-5 shrink-0" />
        <span className="min-w-0">
          <span className="block font-medium">{title}</span>
          <span className="text-muted-foreground block text-sm">{children}</span>
        </span>
      </Link>
      <Button variant="ghost" size="icon" className="text-muted-foreground shrink-0" aria-label={closeLabel}
        onClick={() => {
          setOpen(false);
          onClose().catch(() => {});
        }}>
        <X />
      </Button>
    </aside>
  );
}
