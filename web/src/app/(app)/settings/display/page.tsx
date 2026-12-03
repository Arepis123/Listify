import { cookies } from "next/headers";
import { ThemePicker } from "@/components/theme-picker";
import { LIST_SIZE_COOKIE, parseListSize } from "@/lib/list-size";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { ListSizePicker } from "../list-size-picker";
import { Subpage, SubpageHeader } from "../menu";

export default async function DisplayPage() {
  const jar = await cookies();
  return (
    <Subpage>
      <SubpageHeader title="Display" description="Saved on this device only." />
      <section className="bg-card space-y-3 rounded-xl border p-4">
        <h2 className="font-medium">Appearance</h2>
        <ThemePicker initial={parseTheme(jar.get(THEME_COOKIE)?.value)} />
      </section>
      <section className="bg-card space-y-3 rounded-xl border p-4">
        <div>
          <h2 className="font-medium">List size</h2>
          <p className="text-muted-foreground text-sm">Text size and spacing of list items, when planning and shopping.</p>
        </div>
        <ListSizePicker initial={parseListSize(jar.get(LIST_SIZE_COOKIE)?.value)} />
      </section>
    </Subpage>
  );
}
