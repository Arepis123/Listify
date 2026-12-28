"use client";

import { useState } from "react";
import { Loader2, Pencil, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount } from "@/lib/budget";
import { moneyShort } from "@/lib/format";
import { setBudget } from "../../actions";

/** Set, change or remove the monthly budget (from this month on). Renders its own button. */
export function BudgetDialog({ budget, usual, month }: {
  budget: number | null;
  /** what the household usually spends a month, offered as a starting amount */
  usual: number | null;
  /** this month, e.g. "December 2026" */
  month: string;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onOpenChange(o: boolean) {
    if (busy) return;
    if (o) { setAmount(budget !== null ? String(budget) : ""); setError(null); }
    setOpen(o);
  }

  async function save(value: string | null) {
    if (value !== null && parseAmount(value) === null) {
      setError("Enter an amount, for example 800.");
      return;
    }
    setBusy(value === null ? "remove" : "save");
    let res: Awaited<ReturnType<typeof setBudget>>;
    try {
      res = await setBudget(value);
    } catch {
      res = { error: "Check your connection and try again." };
    }
    setBusy(null);
    if ("error" in res) { setError(res.error); return; }
    setOpen(false);
    toast.success(value === null ? "Budget removed" : "Budget saved");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {budget === null
          ? <Button variant="outline" className="mt-4 w-full"><Target /> Set a monthly budget</Button>
          : <Button variant="ghost" size="icon" className="text-muted-foreground -my-2 -mr-2 shrink-0" aria-label="Change monthly budget"><Pencil /></Button>}
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Monthly budget</DialogTitle>
          <DialogDescription>
            Used every month from {month} until you change it.{budget !== null && " Earlier months keep the budget they had."}
          </DialogDescription>
        </DialogHeader>
        <form id="budget-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(amount); }}>
          <div className="space-y-2">
            <Label htmlFor="budget-amount">Amount (RM)</Label>
            <Input id="budget-amount" inputMode="decimal" autoComplete="off" autoFocus className="tabular-nums" enterKeyHint="done"
              placeholder={usual !== null ? String(usual) : "800"} value={amount} aria-invalid={!!error}
              aria-describedby={error ? "budget-error" : undefined}
              onChange={(e) => { setAmount(e.target.value); setError(null); }} />
            {error && <p id="budget-error" role="alert" className="text-destructive text-sm">{error}</p>}
          </div>
          {usual !== null && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-muted-foreground text-sm">You usually spend about {moneyShort(usual)} a month.</p>
              <Button type="button" variant="outline" size="sm" className="shrink-0"
                onClick={() => { setAmount(String(usual)); setError(null); }}>
                Use {moneyShort(usual)}
              </Button>
            </div>
          )}
        </form>
        <DialogFooter>
          {budget !== null && (
            <Button variant="ghost" className="text-destructive sm:mr-auto" disabled={!!busy} onClick={() => save(null)}>
              {busy === "remove" && <Loader2 className="animate-spin" />} Remove budget
            </Button>
          )}
          <Button variant="outline" disabled={!!busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="budget-form" disabled={!!busy || !amount.trim()}>
            {busy === "save" && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
