import Link from "next/link";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A titled block of rows, like iPhone Settings. */
export function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      {title && <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">{title}</h2>}
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">{children}</ul>
    </section>
  );
}

/** One row: icon, label, the current value (so it often needn't be opened), and a chevron. */
export function SettingsRow({ href, icon: Icon, label, value }: {
  href: string; icon: LucideIcon; label: string; value?: React.ReactNode;
}) {
  return (
    <li>
      <Link href={href} className="active:bg-muted flex min-h-12 items-center gap-3 px-4 py-3">
        <Icon className="text-muted-foreground size-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
        {value != null && <span className="text-muted-foreground max-w-[45%] truncate text-sm">{value}</span>}
        <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
      </Link>
    </li>
  );
}

/** Top of a settings sub-page: back to Settings (or `back`), title, and a line saying what's here. */
export function SubpageHeader({ title, description, back = { href: "/settings", label: "Settings" } }: {
  title: string; description?: string; back?: { href: string; label: string };
}) {
  return (
    <header className="mb-5">
      <div className="flex items-center gap-1">
        <Link href={back.href} aria-label={`Back to ${back.label}`}
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 shrink-0")}>
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
    </header>
  );
}

/** Sub-page body: the same side padding as the rest of the app, sections spaced apart. */
export function Subpage({ children }: { children: React.ReactNode }) {
  return <main className="space-y-5 px-4 pt-6">{children}</main>;
}
