"use client";

import { useState } from "react";
import {
  ChartColumn, CirclePlay, FileSpreadsheet, LifeBuoy, ListChecks, type LucideIcon, Megaphone, ReceiptText, Search,
  ShoppingCart, Smartphone, Tag, Tags, Users,
} from "lucide-react";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { GUIDE, howToHref, searchGuide } from "@/lib/guide";
import { SettingsGroup } from "../menu";
import { GuideRow } from "./guide-row";

const TOPIC_ICONS: Record<string, LucideIcon> = {
  plan: ListChecks, shop: ShoppingCart, receipts: ReceiptText, spending: ChartColumn, prices: Tag,
  export: FileSpreadsheet, household: Users, categories: Tags, phone: Smartphone, help: LifeBuoy,
};
const GROUPS = [...new Set(GUIDE.map((t) => t.group))];

/** The tour, the topics, and a search over all of them that answers while you type. */
export function GuideIndex() {
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const results = searching ? searchGuide(query) : [];

  return (
    <>
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={60} autoComplete="off"
          placeholder="Search, e.g. receipt or budget" aria-label="Search the guide" enterKeyHint="search" className="pl-9" />
      </div>

      {searching ? (
        <section aria-label="Search results" aria-live="polite">
          {results.length > 0 ? (
            <ul className="bg-card divide-y overflow-hidden rounded-xl border">
              {results.map(({ topic, howTo }) => (
                <GuideRow key={howTo.id} href={howToHref(topic, howTo)} title={howTo.title} summary={topic.title} />
              ))}
            </ul>
          ) : (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>Nothing found</EmptyTitle>
                <EmptyDescription>Try one word, such as “receipt”, “invite” or “offline”.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </section>
      ) : (
        <>
          <SettingsGroup>
            <GuideRow href="/welcome?replay=1" icon={CirclePlay} title="Take the quick tour" summary="Listify in four steps" />
            <GuideRow href="/settings/guide/whats-new" icon={Megaphone} title="What's new" summary="The latest features" />
          </SettingsGroup>
          {GROUPS.map((group) => (
            <SettingsGroup key={group} title={group}>
              {GUIDE.filter((t) => t.group === group).map((t) => (
                <GuideRow key={t.id} href={`/settings/guide/${t.id}`} icon={TOPIC_ICONS[t.id]} title={t.title} summary={t.summary} />
              ))}
            </SettingsGroup>
          ))}
        </>
      )}
    </>
  );
}
