"use client";

import { useTransition } from "react";
import { Check, ChevronDown, Home, Loader2, Lock, Plus } from "lucide-react";
import { openPersonalSpace, switchHousehold } from "../actions";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Option = { id: string; name: string; personal: boolean };

/** The line above "Shopping lists": which household is shown, and a quick way to switch. */
export function HouseholdSwitcher({ households, activeId }: { households: Option[]; activeId: string }) {
  const [pending, start] = useTransition();
  const active = households.find((h) => h.id === activeId)!;
  const hasPersonal = households.some((h) => h.personal);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending}
        className="text-muted-foreground hover:text-foreground -ml-1 flex max-w-full items-center gap-1 rounded-md px-1 py-0.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {active.personal && <Lock className="size-3.5 shrink-0" />}
        <span className="truncate">{active.personal ? "Personal · only you" : active.name}</span>
        {pending ? <Loader2 className="size-3.5 shrink-0 animate-spin" /> : <ChevronDown className="size-3.5 shrink-0" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">Show lists from</DropdownMenuLabel>
        {households.map((h) => (
          <DropdownMenuItem key={h.id} disabled={h.id === activeId}
            onSelect={() => start(() => switchHousehold(h.id))}>
            {h.personal ? <Lock /> : <Home />}
            <span className="min-w-0 flex-1 truncate">{h.personal ? "Personal" : h.name}</span>
            {h.personal && <span className="text-muted-foreground text-xs">Only you</span>}
            {h.id === activeId && <Check />}
          </DropdownMenuItem>
        ))}
        {!hasPersonal && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => start(() => openPersonalSpace())}>
              <Plus />
              <span className="flex flex-col">
                <span>Personal space</span>
                <span className="text-muted-foreground text-xs">Your own lists, only you can see them</span>
              </span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
