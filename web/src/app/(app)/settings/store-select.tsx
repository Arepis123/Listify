"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { storeKey } from "@/lib/store-names";
import { StorePicker } from "@/components/store-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const href = (store: string) => (store ? `/settings/categories?store=${encodeURIComponent(store)}` : "/settings/categories");

/**
 * Category order profiles as tabs: Default, then each store with its own order, and "+" to add a
 * store. Adding one starts it from the default order, so its tab is there at once to drag.
 */
export function StoreTabs({ householdId, value, ownOrders, otherStores, defaultOrder }: {
  householdId: string;
  /** the store shown, or "" for Default */
  value: string;
  /** stores with their own order (the tabs) */
  ownOrders: string[];
  /** stores used before without one: one-tap choices when adding */
  otherStores: string[];
  /** category ids in the default order: where a new store's order starts */
  defaultOrder: string[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [store, setStore] = useState("");
  const [saving, setSaving] = useState(false);
  const tabs = ["", ...ownOrders];
  const bar = useRef<HTMLElement>(null);

  // the selected tab may sit off-screen to the right (many stores on a phone): bring it into view
  useEffect(() => {
    const nav = bar.current;
    const tab = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !tab) return;
    const left = tab.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + tab.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollTo({ left: Math.max(0, left - (nav.clientWidth - tab.offsetWidth) / 2) });
    }
  }, [value]);

  async function add() {
    const name = store.trim().slice(0, 40);
    if (!name) return;
    const existing = ownOrders.find((s) => storeKey(s) === storeKey(name));
    if (existing) { setAdding(false); router.push(href(existing)); return; }
    setSaving(true);
    const { error } = await createClient().from("store_layouts").upsert({
      household_id: householdId, store_key: storeKey(name), store_name: name,
      category_ids: defaultOrder, updated_at: new Date().toISOString(),
    });
    setSaving(false);
    if (error) return toast.error("Couldn't add the store. Check your connection.");
    setAdding(false);
    setStore("");
    router.push(href(name));
    router.refresh();
  }

  return (
    <>
      {/* scrolls sideways on a phone when there are many stores */}
      <nav ref={bar} aria-label="Category order for" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max items-center gap-6 border-b">
          {tabs.map((s) => {
            const on = storeKey(s) === storeKey(value);
            return (
              <Link key={s || "default"} href={href(s)} replace scroll={false} aria-current={on ? "page" : undefined}
                className={cn("-mb-px border-b-2 py-2.5 text-[15px] whitespace-nowrap transition-colors",
                  on ? "border-foreground text-foreground font-medium" : "text-muted-foreground hover:text-foreground border-transparent")}>
                {s || "Default"}
              </Link>
            );
          })}
          <button type="button" onClick={() => setAdding(true)}
            className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 py-2.5 text-[15px] whitespace-nowrap">
            <Plus className="size-4" /> Add store
          </button>
        </div>
      </nav>

      <Dialog open={adding} onOpenChange={(o) => { if (!saving) setAdding(o); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Order for which store?</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <StorePicker id="new-order-store" value={store} onChange={setStore} stores={otherStores} />
            <p className="text-muted-foreground text-xs">It starts from the default order; drag to match that store.</p>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline" disabled={saving}>Cancel</Button></DialogClose>
              <Button disabled={!store.trim() || saving}>{saving && <Loader2 className="animate-spin" />} Add store</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
