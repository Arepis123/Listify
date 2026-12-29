import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { money, shortDate } from "@/lib/format";
import { type ListSummary, shopDay } from "@/lib/lists";
import { localDate } from "@/lib/spending";
import { Badge } from "@/components/ui/badge";
import { ShopDay } from "./shop-day";

const STATUS: Record<ListSummary["status"], { label: string; variant: "default" | "secondary" | "outline" }> = {
  planning: { label: "Planning", variant: "secondary" },
  shopping: { label: "Shopping", variant: "default" },
  done: { label: "Done", variant: "outline" },
};

/** One list on the Lists page (used for active lists and for past trips as they load). */
export function ListRow({ list }: { list: ListSummary }) {
  const total = list.list_items.length;
  const done = list.list_items.filter((i) => i.checked).length;
  const spent = list.list_items.reduce((s, i) => s + Number(i.line_total ?? 0), 0);
  const st = STATUS[list.status];
  const ready = list.receipts.some((r) => r.status === "review");
  const day = shopDay(list);
  return (
    // "Receipt ready": straight to the review, that's what there is to do
    <Link href={ready ? `/lists/${list.id}/receipt` : `/lists/${list.id}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors active:bg-muted">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{list.title}</span>
          {list.status !== "done" && <Badge variant={st.variant} className="shrink-0">{st.label}</Badge>}
          {/* background receipt reading: show where it's at without opening the list */}
          {ready ? <Badge className="shrink-0">Receipt ready</Badge>
            : list.receipts.some((r) => r.status === "processing") && <Badge variant="outline" className="shrink-0">Reading receipt</Badge>}
        </div>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {day && <><ShopDay day={day} today={localDate(new Date().toISOString())} /> · </>}
          {list.status === "done"
            ? [shortDate(list.completed_at ?? list.created_at), list.store_name].filter(Boolean).join(" · ")
            : `${done} of ${total} items${list.store_name ? ` · ${list.store_name}` : ""}`}
        </p>
      </div>
      {spent > 0 && <span className="font-medium tabular-nums">{money(spent)}</span>}
      <ChevronRight className="text-muted-foreground size-4 shrink-0" />
    </Link>
  );
}
