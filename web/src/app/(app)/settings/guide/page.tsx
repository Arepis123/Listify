import { Subpage, SubpageHeader } from "../menu";
import { GuideIndex } from "./guide-index";

/** Settings → How Listify works: every feature, step by step. The text is in lib/guide.ts. */
export default function GuidePage() {
  return (
    <Subpage>
      <SubpageHeader title="How Listify works" description="Step-by-step help for everything Listify can do." />
      <GuideIndex />
    </Subpage>
  );
}
