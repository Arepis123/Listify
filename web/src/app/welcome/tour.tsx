"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, CheckCircle2, ChevronRight, CloudOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { finishTour } from "../actions";

// Example data only: shown in the tour, never saved anywhere.
const SHOP = [
  { name: "Eggs (30)", qty: "", done: true },
  { name: "Gardenia bread", qty: "", done: true },
  { name: "Dutch Lady milk 1L", qty: "×2", done: false },
  { name: "Apples", qty: "×6", done: false },
  { name: "Bawang merah", qty: "0.5 kg", done: false },
];
const RECEIPT = [
  { raw: "TELUR GRED A 30S", name: "Eggs (30)", price: 14.5 },
  { raw: "GARDENIA ORIGINAL", name: "Gardenia bread", price: 4.2 },
  { raw: "DUTCH LADY FC 1L  2 X 7.99", name: "Dutch Lady milk 1L", price: 15.98 },
  { raw: "EPAL FUJI", name: "Apples", price: 9.2 },
];
const MONTHS = [["Jun", 318], ["Jul", 402], ["Aug", 356], ["Sep", 441], ["Oct", 379], ["Nov", 412.6]] as const;
const CATEGORIES = [["Meat & Seafood", 120.3], ["Fruit & Veg", 96.4], ["Dairy & Chilled", 74.1], ["Pantry & Dry Goods", 61.8]] as const;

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
      <div className="relative mb-3">
        <div className="bg-card flex h-9 items-center rounded-md border px-3 text-sm">ban<span className="bg-foreground ml-px h-4 w-px animate-pulse" /></div>
        <div className="bg-popover absolute inset-x-0 top-full z-10 mt-1 rounded-md border py-1 text-sm shadow-md">
          <div className="bg-muted mx-1 rounded px-2 py-1.5">Bananas</div>
        </div>
      </div>
      <p className="text-muted-foreground mt-12 mb-1 text-[11px] font-medium uppercase tracking-wider">Dairy & Chilled</p>
      <ul className="divide-y rounded-lg border text-sm">
        {["Eggs (30)", "Dutch Lady milk 1L"].map((n, i) => (
          <li key={n} className="flex items-center justify-between px-3 py-2">{n}<span className="text-muted-foreground tabular-nums">×{i + 1}</span></li>
        ))}
      </ul>
    </Screen>
  );
}

function ShopStep() {
  const [done, setDone] = useState(SHOP.map((s) => s.done));
  const count = done.filter(Boolean).length;
  return (
    <Screen title="Weekly groceries" sub={`${count} of ${SHOP.length} in trolley`}>
      <ul className="divide-y rounded-lg border text-sm">
        {SHOP.map((s, i) => (
          <li key={s.name}>
            <label className="active:bg-muted flex cursor-pointer items-center gap-3 px-3 py-2.5">
              <Checkbox checked={done[i]} onCheckedChange={() => setDone((d) => d.map((v, j) => (j === i ? !v : v)))}
                aria-label={`Tick ${s.name}`} />
              <span className={cn("flex-1", done[i] && "text-muted-foreground line-through")}>{s.name}</span>
              {s.qty && <span className="text-muted-foreground text-xs tabular-nums">{s.qty}</span>}
            </label>
          </li>
        ))}
      </ul>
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
              <span className="flex items-center gap-1.5"><Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />{r.name}</span>
              <span className="tabular-nums">{rm(r.price)}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-1.5 text-xs">
        <CheckCircle2 className="size-3.5 shrink-0" />
        <span>Items add up to <b className="tabular-nums">{rm(total)}</b>, matches the receipt.</span>
      </p>
    </Screen>
  );
}

function SpendStep() {
  const max = Math.max(...MONTHS.map(([, v]) => v));
  const catMax = Math.max(...CATEGORIES.map(([, v]) => v));
  return (
    <Screen title="Spent in November" sub="Example household">
      <p className="text-2xl font-semibold tracking-tight tabular-nums">{rm(412.6)}</p>
      <div className="mt-3 flex h-16 items-end gap-2">
        {MONTHS.map(([m, v], i) => (
          <div key={m} className="flex flex-1 flex-col items-center gap-1">
            <div className={cn("w-full max-w-7 rounded-t-[3px]", i === MONTHS.length - 1 ? "bg-primary" : "bg-primary/25")}
              style={{ height: `${(v / max) * 48}px` }} />
            <span className="text-muted-foreground text-[10px]">{m}</span>
          </div>
        ))}
      </div>
      <ul className="mt-3 space-y-2 text-sm">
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
  { title: "Plan at home", body: "Make a list together. Everyone in your household sees changes live, and names you've used before are suggested as you type.", view: PlanStep },
  { title: "Tick in the aisle", body: "Tap items as they go in the trolley. It works with no signal in the store and syncs when you're back online.", view: ShopStep },
  { title: "Snap the receipt", body: "Take a photo at the till or at home. Items and prices are read for you, and you're notified when it's ready to check.", view: ScanStep },
  { title: "See where it goes", body: "Each confirmed receipt builds your monthly spending by category and store, and the price history of everything you buy.", view: SpendStep },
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
            className="flex w-full shrink-0 snap-center flex-col justify-center gap-6 px-6 py-6">
            <div className="mx-auto w-full max-w-sm"><s.view /></div>
            <div className="mx-auto w-full max-w-sm text-center">
              <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
              <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">{s.body}</p>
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
