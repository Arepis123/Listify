"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DatePicker } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { UNCATEGORISED } from "@/lib/categories";
import type { Expense } from "@/lib/spending";
import { deleteExpense, saveExpense } from "../../actions";

/** Add spending that has no receipt, or change / delete one. `children` is what opens it. */
export function ExpenseDialog({ children, expense, categories, today, month }: {
  children: React.ReactNode;
  /** the one to change; omit to add */
  expense?: Expense;
  categories: { id: string; name: string }[];
  /** yyyy-mm-dd in Malaysian time */
  today: string;
  /** the month on screen (yyyy-mm) */
  month: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ amount: "", place: "", date: today, categoryId: "" });
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setError(null); };

  function onOpenChange(o: boolean) {
    if (busy) return;
    if (o) {
      setForm(expense
        ? { amount: String(expense.amount), place: expense.place, date: expense.spent_on, categoryId: expense.category_id ?? "" }
        : { amount: "", place: "", date: today, categoryId: "" });
      setError(null);
    }
    setOpen(o);
  }

  async function run<T extends { ok: true } | { error: string }>(kind: "save" | "delete", action: () => Promise<T>) {
    setBusy(kind);
    let res: T | { error: string };
    try {
      res = await action();
    } catch {
      res = { error: "Check your connection and try again." };
    }
    setBusy(null);
    if ("error" in res) { setError(res.error); return null; }
    setOpen(false);
    return res as Exclude<T, { error: string }>;
  }

  async function save() {
    const res = await run("save", () => saveExpense({ ...form, id: expense?.id, categoryId: form.categoryId || null }));
    if (!res) return;
    toast.success(expense ? "Spending updated" : "Spending added");
    if (res.alert) toast.warning(res.alert.title, { description: res.alert.body, duration: 8000 });
    // dated in another month: show it there, or it would seem to have vanished
    if (form.date.slice(0, 7) !== month) router.push(`/spending?m=${form.date.slice(0, 7)}`);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>{children}</DialogTrigger>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{expense ? "Change spending" : "Add spending without a receipt"}</DialogTitle>
            <DialogDescription>Counts towards the month and its budget.</DialogDescription>
          </DialogHeader>
          <form id="expense-form" className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="expense-amount">Amount (RM)</Label>
              <Input id="expense-amount" inputMode="decimal" autoComplete="off" autoFocus={!expense} placeholder="35"
                className="tabular-nums" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="expense-date">Date</Label>
              <DatePicker id="expense-date" className="h-10" value={form.date} max={today} onChange={(date) => date && set({ date })} />
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="expense-place">Where or what for</Label>
              <Input id="expense-place" autoComplete="off" maxLength={60} placeholder="Pasar malam" enterKeyHint="done"
                value={form.place} onChange={(e) => set({ place: e.target.value })} />
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="expense-category">Category</Label>
              <NativeSelect id="expense-category" className="w-full" value={form.categoryId}
                onChange={(e) => set({ categoryId: e.target.value })}>
                <NativeSelectOption value="">{UNCATEGORISED.name}</NativeSelectOption>
                {categories.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
              </NativeSelect>
            </div>
            {error && <p role="alert" className="text-destructive col-span-2 text-sm">{error}</p>}
          </form>
          <DialogFooter>
            {expense && (
              <Button variant="ghost" className="text-destructive sm:mr-auto" disabled={!!busy} onClick={() => setConfirmDelete(true)}>
                {busy === "delete" && <Loader2 className="animate-spin" />} Delete
              </Button>
            )}
            <Button variant="outline" disabled={!!busy} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" form="expense-form" disabled={!!busy || !form.amount.trim() || !form.place.trim()}>
              {busy === "save" && <Loader2 className="animate-spin" />} {expense ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {expense && (
        <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title="Delete this spending?"
          description="It no longer counts towards the month, for everyone in the household."
          onConfirm={async () => { if (await run("delete", () => deleteExpense(expense.id))) toast.success("Spending deleted"); }} />
      )}
    </>
  );
}
