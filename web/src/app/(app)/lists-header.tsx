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
import { HouseholdSwitcher } from "./household-switcher";
import { ListSearch } from "./list-search";

type Option = { id: string; name: string; personal: boolean };

/**
 * Top of the Lists page, kept to one line: which household, the title, and two buttons. Search
 * opens a field under the title (and stays open while a search is active); + makes a new list
 * (named "Groceries 3 Dec 26", renamable from its menu) or starts from a receipt.
 */
export function ListsHeader({ households, activeId, search }: { households: Option[]; activeId: string; search: string }) {
  const [searching, setSearching] = useState(search !== "");
  const router = useRouter();
  const [creating, startCreate] = useTransition();

  function newList() {
    startCreate(async () => {
      let res: Awaited<ReturnType<typeof createList>>;
      try {
        res = await createList();
      } catch {
        res = { error: "Check your connection and try again." };
      }
      if ("error" in res) toast.error(`Couldn't create the list. ${res.error}`);
      else router.push(`/lists/${res.id}`);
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
          onClick={() => setSearching((s) => !s)}>
          {searching ? <X className="size-5" /> : <Search className="size-5" />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="New list" disabled={creating} className="-mr-2">
              {creating ? <Loader2 className="size-5 animate-spin" /> : <Plus className="size-5" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={newList}>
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
      {searching && (
        <div className="mt-3">
          {/* closing the field (X above) also clears the search */}
          <ListSearch initial={search} autoFocus={search === ""} clearOnUnmount />
        </div>
      )}
    </header>
  );
}
