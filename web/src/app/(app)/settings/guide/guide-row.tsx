import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

/** A row of the guide: title, a line about it, and where it goes. For inside a SettingsGroup. */
export function GuideRow({ href, icon: Icon, title, summary }: { href: string; icon?: LucideIcon; title: string; summary: string }) {
  return (
    <li>
      <Link href={href} className="active:bg-muted flex items-center gap-3 px-4 py-3">
        {Icon && <Icon className="text-muted-foreground size-5 shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          <span className="text-muted-foreground block text-sm">{summary}</span>
        </span>
        <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
      </Link>
    </li>
  );
}
