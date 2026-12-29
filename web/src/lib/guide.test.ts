// Run: npx tsx src/lib/guide.test.ts
// The guide has to match the app: every button it names, screen it opens and example it gives.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type PastedItem, parseEntry, parseList } from "./entry";
import { GUIDE, ICONS, howToHref, plain, searchGuide, topicById } from "./guide";

const SRC = join(__dirname, "..");
const all = GUIDE.flatMap((t) => t.howTos.map((h) => ({ ...h, topic: t })));
const lines = all.flatMap((h) => [...h.steps, ...(h.tip ? [h.tip] : [])].map((text) => ({ at: `${h.topic.id}/${h.id}`, text })));

// ids are used in addresses, so they're unique and plain
const ids = [...GUIDE.map((t) => t.id), ...all.map((h) => h.id)];
assert.equal(new Set(all.map((h) => h.id)).size, all.length);
assert.equal(new Set(GUIDE.map((t) => t.id)).size, GUIDE.length);
for (const id of ids) assert.match(id, /^[a-z]+(-[a-z]+)*$/);
for (const h of all) assert.ok(h.steps.length > 0, h.id);

// markup is complete, and there are no emojis
for (const { at, text } of lines) {
  assert.equal((text.match(/\*\*/g) ?? []).length % 2, 0, `${at}: unfinished ** in "${text}"`);
  for (const [, icon] of text.matchAll(/\{(.*?)\}/g)) assert.ok(icon in ICONS, `${at}: no icon {${icon}}`);
  assert.doesNotMatch(plain(text), /[*{}]|undefined/, at);
  assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, at);
}

// every **label** is written that way somewhere in the app (not counting the guide and the tour).
// The trip's receipt button gets its text from lib/trip-receipts.ts
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => (f.endsWith(".tsx") || f === "lib/trip-receipts.ts") && !f.includes("settings/guide") && !f.startsWith("app/welcome"));
const app = files.map((f) => readFileSync(join(SRC, f), "utf8")).join("\n").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const PHONE = new Set(["Add to Home Screen"]); // the phone's own wording
const labels = new Set(lines.flatMap(({ text }) => [...text.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1])));
for (const label of labels) {
  if (PHONE.has(label)) continue;
  const literal = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(app, new RegExp(`(?:^|[>"'\`}])\\s*${literal}\\s*(?:$|[<"'\`{(])`, "m"), `The app has no "${label}"`);
}

// a how-to mentioned by name exists
for (const { at, text } of lines) {
  for (const [, title] of text.matchAll(/see “(.+?)”/g)) assert.ok(all.some((h) => h.title === title), `${at}: "${title}"`);
}

// links go to pages that exist, and each topic has an icon
for (const h of all) if (h.link) assert.ok(existsSync(join(SRC, "app/(app)", h.link.href, "page.tsx")), h.link.href);
const index = readFileSync(join(SRC, "app/(app)/settings/guide/guide-index.tsx"), "utf8");
for (const t of GUIDE) assert.match(index, new RegExp(`\\b${t.id}: [A-Z]`), `no icon for ${t.id}`);
assert.equal(topicById("shop")?.title, "Shop with a list");
assert.equal(topicById("nope"), undefined);
assert.equal(howToHref(GUIDE[0], GUIDE[0].howTos[0]), "/settings/guide/plan?show=new-list#new-list");

// the examples are what the app really makes of them
const show = (i: Omit<PastedItem, "note"> & { note?: string | null }) =>
  `${i.name}${i.amount ? ` ×${i.quantity}${i.unit ? ` ${i.unit}` : ""}` : ""}${i.note ? `, note: ${i.note}` : ""}`;
let examples = 0;
for (const h of all) for (const [typed, result] of h.examples ?? []) {
  const got = h.id === "paste-list" ? parseList(typed).map(show).join(" and ") : show(parseEntry(typed));
  assert.equal(got, result, typed);
  examples++;
}
assert.equal(examples, 6);

// search: English and Malay, whole questions, plurals, best match first
const first = (q: string) => searchGuide(q)[0]?.howTo.id;
assert.equal(first("budget"), "budget");
assert.equal(first("shopping day"), "shopping-day");
assert.equal(first("reminder"), "shopping-day");
assert.equal(first("running low"), "running-low");
assert.equal(first("nak habis"), "running-low");
assert.equal(first("peringatan"), "shopping-day");
assert.equal(first("bajet"), "budget");
assert.equal(first("long receipts"), "long-receipt");
assert.equal(first("two receipts"), "two-receipts");
assert.equal(first("dua resit"), "two-receipts");
assert.equal(first("separate receipt"), "two-receipts");
assert.equal(first("forgot a receipt"), "add-receipt-later");
assert.equal(first("remove receipt"), "remove-receipt");
assert.equal(first("same receipt twice"), "remove-receipt");
assert.equal(first("how do I invite my family?"), "invite");
assert.equal(first("macam mana imbas resit"), "scan");
assert.equal(first("whatsapp"), "paste-list");
assert.equal(first("offline"), "no-signal");
assert.equal(first("dark mode"), "display");
assert.equal(first("excel"), "export-file");
assert.equal(first("password"), "account");
assert.equal(first("merge"), "merge-items");
assert.equal(first("gabung item"), "merge-items");
assert.ok(searchGuide("note").some((r) => r.howTo.id === "change-items"));
assert.deepEqual(searchGuide("zebra"), []);
assert.deepEqual(searchGuide("how do i"), []);
assert.deepEqual(searchGuide("  "), []);

console.log(`guide: ${GUIDE.length} topics, ${all.length} how-tos, ${labels.size} labels checked`);
