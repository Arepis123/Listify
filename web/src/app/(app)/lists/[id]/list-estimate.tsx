import { AlertTriangle } from "lucide-react";
import { moneyShort } from "@/lib/format";
import type { Estimate } from "@/lib/estimate";
import { monthLabel } from "@/lib/spending";

/** What the list will roughly cost, against what's left of this month's budget (when there is one). */
export function ListEstimate({ estimate, budget }: {
  estimate: Estimate; budget: { month: string; left: number } | null;
}) {
  if (!estimate.priced) return null; // nothing to go on yet
  const about = Math.max(1, Math.round(estimate.total)); // sen would look more exact than it is
  const n = estimate.unpriced.length;
  const over = budget !== null && estimate.total > budget.left;
  const month = budget && monthLabel(budget.month, "full");
  return (
    <section aria-label="Estimated cost" className="bg-muted/50 mb-4 rounded-xl border px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-medium tabular-nums">About {moneyShort(about)}</p>
        {budget && (
          <p className={over ? "flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
            {over && <AlertTriangle aria-hidden className="size-4 shrink-0" />}
            <span className="tabular-nums">
              {budget.left > 0 ? `${over ? "Only " : ""}${moneyShort(Math.floor(budget.left) || budget.left)} left in ${month}`
                : `${month}'s budget is used up`}
            </span>
          </p>
        )}
      </div>
      <p className="text-muted-foreground mt-0.5 text-xs">
        From the last prices you paid.{n > 0 && ` ${n} item${n === 1 ? " has" : "s have"} no price yet.`}
      </p>
    </section>
  );
}
