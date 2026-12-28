import {
  ChevronLeft, ChevronRight, GripVertical, type LucideIcon, Minus, MoreHorizontal, Pencil, Plus, Tag, Trash2, Weight, X,
} from "lucide-react";
import { ICONS } from "@/lib/guide";

const ICON: Record<keyof typeof ICONS, LucideIcon> = {
  plus: Plus, minus: Minus, more: MoreHorizontal, tag: Tag, remove: X, weight: Weight, pencil: Pencil,
  grip: GripVertical, trash: Trash2, back: ChevronLeft, next: ChevronRight,
};

/** A line of the guide: **button names** stand out, and {icons} look like they do in the app. */
export function GuideText({ children }: { children: string }) {
  return children.split(/(\*\*[^*]+\*\*|\{\w+\})/).map((part, i) => {
    if (part.startsWith("**")) return <b key={i} className="text-foreground font-semibold">{part.slice(2, -2)}</b>;
    if (!part.startsWith("{")) return part;
    const name = part.slice(1, -1) as keyof typeof ICONS;
    const Icon = ICON[name];
    return (
      <span key={i} className="bg-background relative -top-px inline-flex size-5.5 items-center justify-center rounded-md border align-middle">
        <Icon aria-hidden className="size-3.5" />
        <span className="sr-only">{ICONS[name]}</span>
      </span>
    );
  });
}
