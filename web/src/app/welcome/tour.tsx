"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, CheckCircle2, ChevronRight, CloudOff, Minus, Plus, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { finishTour } from "../actions";

// Example data only: shown in the tour, never saved anywhere. One trip through all four pages.
const SHOP: { name: string; qty?: string; note?: string; done: boolean; by?: string }[] = [
  { name: "Dutch Lady milk 1L", qty: "×2", note: "the blue packet", done: false },
  { name: "Bawang merah", qty: "×0.5 kg", done: false },
  { name: "Eggs (30)", done: true, by: "Aina" },
  { name: "Apples", qty: "×6", done: true },
];
const RECEIPT = [
  { raw: "TELUR GRED A 30S", name: "Eggs (30)", price: 14.5 },
  { raw: "DUTCH LADY FC 1L  2 X 7.99", name: "Dutch Lady milk 1L", price: 15.98 },
  { raw: "GARDENIA ORIGINAL", name: "Gardenia bread", price: 4.2 },
  { raw: "EPAL FUJI  1.200 KG X 7.67", name: "Apples", weight: "1.2 kg at RM 7.67/kg", price: 9.2 },
];
const MONTHS = [["Jun", 318], ["Jul", 402], ["Aug", 356], ["Sep", 655], ["Oct", 379], ["Nov", 412.6]] as const;
const BUDGET = 550;
const CATEGORIES = [["Meat & Seafood", 120.3], ["Fruit & Veg", 96.4]] as const;

const rm = (n: number) => `RM ${n.toFixed(2)}`;

/** A small framed "screen" holding example content. */
function Screen({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="bg-background w-full rounded-2xl border p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className="text-muted-foreground text-xs">{sub}</p>
        </div>
        <Badge variant="outline" className="text-muted-foreground shrink-0 font-normal">Example</Badge>
      </div>
      {children}
    </div>
  );
}

function PlanStep() {
  return (
    <Screen title="Weekly groceries" sub="2 items · Planning">
      <div className="relative">
        <div className="bg-card flex h-9 items-center rounded-md border px-3 text-sm">6 app<span className="bg-foreground ml-px h-4 w-px animate-pulse" /></div>
        <div className="bg-popover absolute inset-x-0 top-full z-10 mt-1 rounded-md border py-1 text-sm shadow-md">
          <div className="bg-muted mx-1 rounded px-2 py-1.5">Apples</div>
        </div>
      </div>
      <div className="bg-muted/50 mt-14 rounded-lg border px-3 py-2 text-sm">
        <p className="flex justify-between gap-2"><span className="font-medium">About RM 30</span> <span className="text-muted-foreground">RM 181 left in November</span></p>
        <p className="text-muted-foreground mt-0.5 text-xs">From the last prices you paid.</p>
      </div>
      <p className="text-muted-foreground mt-3 mb-1 text-[11px] font-medium uppercase tracking-wider">Dairy & Chilled</p>
      <ul className="divide-y rounded-lg border text-sm">
        {[["Eggs (30)", ""], ["Dutch Lady milk 1L", "the blue packet"]].map(([n, note], i) => (
          <li key={n} className="flex items-center gap-2.5 py-1.5 pr-1.5 pl-3">
            <Tag aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{n}</span>
              {note && <span className="text-muted-foreground block text-xs">{note}</span>}
            </span>
            <span className="flex h-7 items-center gap-2 rounded-md border px-1.5 tabular-nums">
              <Minus aria-hidden className={cn("size-3.5", i === 0 && "opacity-40")} />{i + 1}<Plus aria-hidden className="size-3.5" />
            </span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

/** Ticking works, as on a real list: a ticked item moves to the trolley, and back. */
function ShopStep() {
  const [items, setItems] = useState(SHOP);
  const count = items.filter((i) => i.done).length;
  // ticked here: by you, so without a name
  const toggle = (name: string) => setItems((cur) => cur.map((i) => (i.name === name ? { ...i, done: !i.done, by: undefined } : i)));
  return (
    <Screen title="Weekly groceries" sub={`${count} of ${items.length} in trolley`}>
      <div className="bg-card text-muted-foreground mb-3 flex h-9 items-center rounded-md border px-3 text-sm">Forgot something?</div>
      {[false, true].map((done) => {
        const shown = items.filter((i) => i.done === done);
        return shown.length > 0 && (
          <div key={String(done)}>
            {done && <p className="text-muted-foreground mt-3 mb-1 text-[11px] font-medium uppercase tracking-wider">In trolley</p>}
            <ul className="divide-y rounded-lg border text-sm">
              {shown.map((i) => (
                <li key={i.name}>
                  <label className="active:bg-muted flex cursor-pointer items-center gap-3 px-3 py-2">
                    <Checkbox checked={done} onCheckedChange={() => toggle(i.name)} aria-label={`Tick ${i.name}`} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate", done && "text-muted-foreground line-through")}>{i.name}</span>
                      {i.note && <span className="text-muted-foreground block text-xs">{i.note}</span>}
                      {i.by && <span className="text-muted-foreground block text-xs">by {i.by}</span>}
                    </span>
                    {i.qty && <span className="text-muted-foreground text-xs tabular-nums">{i.qty}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <p className="text-muted-foreground mt-3 flex items-center gap-1.5 text-xs">
        <CloudOff className="size-3.5" /> No signal? Ticks and new items sync later.
      </p>
    </Screen>
  );
}

function ScanStep() {
  const total = RECEIPT.reduce((s, r) => s + r.price, 0);
  return (
    <Screen title="Receipt · Lotus's" sub="Read in the background">
      <ul className="divide-y rounded-lg border text-sm">
        {RECEIPT.map((r) => (
          <li key={r.raw} className="px-3 py-2">
            <p className="text-muted-foreground truncate font-mono text-[11px]">{r.raw}</p>
            <p className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />{r.name}
                {r.weight && <span className="text-muted-foreground truncate text-xs">{r.weight}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{rm(r.price)}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-1.5 text-xs">
        <CheckCircle2 className="size-3.5 shrink-0" />
        <span>Items add up to <b className="tabular-nums">{rm(total)}</b>, matches the receipt.</span>
      </p>
      {/* shown once the receipt is confirmed */}
      <div className="bg-muted/50 mt-3 flex items-center justify-between gap-2 rounded-lg border py-1.5 pr-1.5 pl-3 text-sm">
        <span><b className="font-medium">1 item</b> <span className="text-muted-foreground">wasn&apos;t bought</span></span>
        <span className="bg-background shrink-0 rounded-md border px-2 py-1 text-xs font-medium">Move to a list</span>
      </div>
    </Screen>
  );
}

/** Like the Spending page: what's left of the budget, and the months against it. */
function SpendStep() {
  const max = Math.max(...MONTHS.map(([, v]) => v));
  const catMax = Math.max(...CATEGORIES.map(([, v]) => v));
  const spent = MONTHS[MONTHS.length - 1][1];
  return (
    <Screen title="Spent in November" sub="5 receipts + 1 without">
      <p className="text-2xl font-semibold tracking-tight tabular-nums">{rm(spent)}</p>
      <div className="bg-primary/15 mt-2.5 h-2 overflow-hidden rounded-full">
        <div className="bg-primary h-full rounded-full" style={{ width: `${(spent / BUDGET) * 100}%` }} />
      </div>
      <p className="mt-1.5 flex justify-between gap-2 text-sm">
        <span><b className="font-semibold tabular-nums">{rm(BUDGET - spent)} left</b> <span className="text-muted-foreground">of RM {BUDGET}</span></span>
        <span className="text-muted-foreground">8 days to go</span>
      </p>
      <div className="mt-3 flex h-12 items-end gap-2 border-b">
        {MONTHS.map(([m, v], i) => (
          <div key={m} className="relative flex h-full flex-1 items-end justify-center">
            {/* over the budget: red, and it crosses the line */}
            <div className={cn("w-full max-w-7 rounded-t-[3px]",
              v > BUDGET ? "bg-destructive/40" : i === MONTHS.length - 1 ? "bg-primary" : "bg-primary/25")}
              style={{ height: `${(v / max) * 100}%` }} />
            <span aria-hidden className="border-muted-foreground absolute -inset-x-1 border-t-[1.5px] border-dashed"
              style={{ bottom: `${(BUDGET / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="text-muted-foreground mt-1 flex gap-2 text-center text-[10px]">
        {MONTHS.map(([m]) => <span key={m} className="flex-1">{m}</span>)}
      </div>
      <p className="text-muted-foreground mt-1 flex items-center gap-1.5 text-[11px]">
        <span aria-hidden className="border-muted-foreground w-4 border-t-[1.5px] border-dashed" /> Budget RM {BUDGET}
      </p>
      <ul className="mt-2.5 space-y-2 text-sm">
        {CATEGORIES.map(([c, v]) => (
          <li key={c}>
            <div className="flex justify-between"><span>{c}</span><span className="tabular-nums">{rm(v)}</span></div>
            <div className="bg-muted mt-1 h-1.5 rounded-full"><div className="bg-primary h-full rounded-full" style={{ width: `${(v / catMax) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

const STEPS = [
  { title: "Plan at home", body: "Everyone at home adds to the same list, live. Type items or paste a whole message, add notes, and see roughly what it will cost.", view: PlanStep },
  { title: "Tick in the aisle", body: "Tap items as they go in the trolley, and add what you forgot. Shopping together? You see who ticked what.", view: ShopStep },
  { title: "Snap the receipt", body: "You're told when it's ready to check. Two receipts for one trip? Add both. What you didn't buy can go on your next list.", view: ScanStep },
  { title: "See where it goes", body: "Set a monthly budget and see what's left. Receipts add up by category and store, and build your price history.", view: SpendStep },
];

export function Tour({ next, replay }: { next: string; replay: boolean }) {
  const [step, setStep] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const last = step === STEPS.length - 1;

  function goTo(i: number) {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }

  return (
    <main className="bg-muted/40 flex min-h-dvh flex-col pt-[env(safe-area-inset-top)] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between px-4 pt-4">
        <p className="text-sm font-semibold">How Listify works</p>
        {/* hidden (not removed) on the last step, so the header doesn't shift */}
        <form action={finishTour} className={cn(last && "invisible")} aria-hidden={last || undefined}>
          <input type="hidden" name="next" value={next} />
          <Button variant="ghost" size="sm" className="text-muted-foreground -mr-2" tabIndex={last ? -1 : undefined}>
            {replay ? "Close" : "Skip"}
          </Button>
        </form>
      </div>

      {/* swipe between steps (or use the button) */}
      <div ref={track} onScroll={(e) => setStep(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-roledescription="carousel">
        {STEPS.map((s, i) => (
          <section key={s.title} aria-roledescription="slide" aria-label={`${i + 1} of ${STEPS.length}: ${s.title}`}
            className="flex w-full shrink-0 snap-center flex-col justify-center gap-6 px-6 py-3">
            <div className="mx-auto w-full max-w-sm"><s.view /></div>
            <div className="mx-auto w-full max-w-sm text-center">
              <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
              <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed text-balance">{s.body}</p>
              {/* opened from the guide, it's where Done goes back to */}
              {!replay && i === STEPS.length - 1 && (
                <p className="text-muted-foreground mt-3 text-xs">
                  Step-by-step help is in Settings, under How Listify works.
                </p>
              )}
            </div>
          </section>
        ))}
      </div>

      <div className="mx-auto w-full max-w-sm space-y-4 px-6">
        <div className="flex justify-center gap-2" role="tablist" aria-label="Steps">
          {STEPS.map((s, i) => (
            <button key={s.title} type="button" role="tab" aria-selected={i === step} aria-label={`Step ${i + 1}: ${s.title}`}
              onClick={() => goTo(i)}
              className={cn("h-2 rounded-full transition-all", i === step ? "bg-foreground w-6" : "bg-foreground/20 w-2")} />
          ))}
        </div>
        {last ? (
          <form action={finishTour}>
            <input type="hidden" name="next" value={next} />
            <Button size="lg" className="w-full">
              {replay ? "Done" : next === "/onboarding" ? <>Set up your household <ArrowRight /></> : <>Get started <ArrowRight /></>}
            </Button>
          </form>
        ) : (
          <Button size="lg" className="w-full" onClick={() => goTo(step + 1)}>
            Next <ChevronRight />
          </Button>
        )}
      </div>
    </main>
  );
}
