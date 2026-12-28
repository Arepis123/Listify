import { requireHousehold } from "@/lib/household";
import { shortDate } from "@/lib/format";
import { howToLink } from "@/lib/guide";
import { UPDATES, unseenUpdate } from "@/lib/whats-new";
import { SettingsGroup, Subpage, SubpageHeader } from "../../menu";
import { GuideRow } from "../guide-row";
import { MarkSeen } from "./mark-seen";

export const metadata = { title: "What's new · Listify" };

/** Everything announced so far, newest first; each opens its how-to. The text is in lib/whats-new.ts. */
export default async function WhatsNewPage() {
  const { supabase } = await requireHousehold();
  const unseen = await unseenUpdate(supabase);
  return (
    <Subpage>
      <SubpageHeader title="What's new" description="Tap one to see how to use it."
        back={{ href: "/settings/guide", label: "How Listify works" }} />
      {unseen && <MarkSeen date={unseen.date} />}
      {UPDATES.map((u) => (
        <SettingsGroup key={u.date} title={shortDate(u.date)}>
          {u.items.map((i) => <GuideRow key={i.title} href={howToLink(i.howTo) ?? "/settings/guide"} title={i.title} summary={i.text} />)}
        </SettingsGroup>
      ))}
    </Subpage>
  );
}
