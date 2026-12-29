"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, ReceiptText, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createList } from "../actions";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShopDayPicker } from "@/components/shop-day-picker";
import { StorePicker } from "@/components/store-picker";
import { HouseholdSwitcher } from "./household-switcher";
import { ListSearch } from "./list-search";

type Option = { id: string; name: string; personal: boolean };

/**
 * Top of the Lists page, kept to one line: which household, the title, and two buttons. Search
 * opens a field under the title (and stays open while a search is active); + makes a new list
 * (named "Groceries 3 Dec 26", renamable from its menu) or starts from a receipt.
 */
export function ListsHeader({ households, activeId, search, stores }: {
  households: Option[]; activeId: string; search: string;
  /** stores used before, for the New list sheet */
  stores: string[];
}) {
  const [searching, setSearching] = useState(search !== "");
  const router = useRouter();
  const [creating, startCreate] = useTransition();
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [store, setStore] = useState("");
  const [day, setDay] = useState("");

  function newList() {
    startCreate(async () => {
      let res: Awaited<ReturnType<typeof createList>>;
      try {
        res = await createList(title, store, day);
      } catch {
        res = { error: "Check your connection and try again." };
      }
      if ("error" in res) toast.error(`Couldn't create the list. ${res.error}`);
      else {
        setNewOpen(false);
        setTitle("");
        setStore("");
        setDay("");
        router.push(`/lists/${res.id}`);
      }
    });
  }

  return (
    <header className="mb-5">
      <div className="flex items-end gap-1">
        <div className="min-w-0 flex-1">
          <HouseholdSwitcher households={households} activeId={activeId} />
          <h1 className="truncate text-2xl font-semibold tracking-tight">Shopping lists</h1>
        </div>
        <Button variant="ghost" size="icon" aria-label={searching ? "Close search" : "Search lists"} aria-pressed={searching}
          onClick={() => {
            // closing also shows all lists again (only on this tap, so opening a page with a
            // search in its address keeps it)
            if (searching && new URLSearchParams(window.location.search).get("q")) router.replace("/", { scroll: false });
            setSearching((s) => !s);
          }}>
          {searching ? <X className="size-5" /> : <Search className="size-5" />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="New list" disabled={creating} className="-mr-2">
              {creating ? <Loader2 className="size-5 animate-spin" /> : <Plus className="size-5" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={() => setNewOpen(true)}>
              <Plus />
              <span className="flex flex-col">
                <span>New list</span>
                <span className="text-muted-foreground text-xs">Plan what to buy</span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/scan">
                <ReceiptText />
                <span className="flex flex-col">
                  <span>Scan a receipt</span>
                  <span className="text-muted-foreground text-xs">Bought without a list</span>
                </span>
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Dialog open={newOpen} onOpenChange={(o) => { if (!creating) setNewOpen(o); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New list</DialogTitle>
          </DialogHeader>
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); newList(); }}>
            {/* with many stores it's taller than a phone: the fields scroll, the buttons stay */}
            <div className="-mx-4 -my-1 max-h-[calc(100dvh-13.5rem)] space-y-5 overflow-y-auto px-4 py-1">
              <div className="space-y-2">
                <Label htmlFor="new-title">Name</Label>
                <Input id="new-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120}
                  placeholder="Leave empty for today's date" autoComplete="off" enterKeyHint="done" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-store">Store <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <StorePicker id="new-store" value={store} onChange={setStore} stores={stores} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-day">Shopping day <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <ShopDayPicker id="new-day" value={day} onChange={setDay} />
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline" disabled={creating}>Cancel</Button></DialogClose>
              <Button disabled={creating}>{creating && <Loader2 className="animate-spin" />} Create list</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {searching && (
        <div className="mt-3">
          {/* closing the field (X above) also clears the search */}
          <ListSearch initial={search} autoFocus={search === ""} hideClear />
        </div>
      )}
    </header>
  );
}
