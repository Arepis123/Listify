import { requireHousehold } from "@/lib/household";
import { HouseholdsCard } from "../households-card";
import { Subpage, SubpageHeader } from "../menu";

export default async function HouseholdsPage() {
  const { household, households } = await requireHousehold();
  return (
    <Subpage>
      <SubpageHeader title="Switch or join" />
      <HouseholdsCard households={households} activeId={household.id} />
    </Subpage>
  );
}
