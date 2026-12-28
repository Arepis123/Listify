// Run: npx tsx src/lib/entry.test.ts
import assert from "node:assert/strict";
import { combineSame, foldInto, parseEntry, parseList } from "./entry";
import { knownNames } from "./item-names";

const entry = (s: string) => { const e = parseEntry(s); return [e.name, e.quantity, e.unit, e.amount]; };
assert.deepEqual(entry("milk"), ["Milk", 1, null, false]);
assert.deepEqual(entry("2 milk"), ["Milk", 2, null, true]);
assert.deepEqual(entry("1.5 kg chicken"), ["Chicken", 1.5, "kg", true]);
assert.deepEqual(entry("1,5kg ayam"), ["Ayam", 1.5, "kg", true]);
assert.deepEqual(entry("eggs x2"), ["Eggs", 2, null, true]);
assert.deepEqual(entry("2 x Milk 1L"), ["Milk 1L", 2, null, true]);
assert.deepEqual(entry("2 botol kicap"), ["Kicap", 2, "btl", true]);
assert.deepEqual(entry("2 packs of noodles"), ["Noodles", 2, "pack", true]);
assert.deepEqual(entry("2 granola"), ["Granola", 2, null, true]); // not "g"
assert.deepEqual(entry("0 milk"), ["Milk", 1, null, true]);
// a number that's part of the name
assert.deepEqual(entry("Kotex 2"), ["Kotex 2", 1, null, false]);
assert.deepEqual(entry("100 plus"), ["100 plus", 1, null, false]);

/** "2 kg Ayam (note)" */
const show = (text: string, known: string[] = []) => parseList(text, knownNames(known)).map((i) =>
  `${i.amount ? `${i.quantity}${i.unit ? ` ${i.unit}` : ""} ` : ""}${i.name}${i.note ? ` (${i.note})` : ""}`);

// lines, bullets and numbering
assert.deepEqual(show("milk\n\n- 2 eggs\n• roti\n* tepung\n1. gula\n2) garam\n3.kicap\n[ ] sabun\n☐ tisu"),
  ["Milk", "2 Eggs", "Roti", "Tepung", "Gula", "Garam", "Kicap", "Sabun", "Tisu"]);
assert.deepEqual(show("1.5 kg ayam\n1. 2 kg ikan"), ["1.5 kg Ayam", "2 kg Ikan"]); // an amount isn't numbering
// commas
assert.deepEqual(show("telur, susu, 1,5 kg ayam; roti"), ["Telur", "Susu", "1.5 kg Ayam", "Roti"]);
assert.deepEqual(show("ayam, 1 kg, susu"), ["1 kg Ayam", "Susu"]);
// amounts after the name
assert.deepEqual(show("ayam 1kg\nroti 2 bungkus\nmilk - 2\nbawang: 500g\ntelur (2)\ntelur x3 biji"),
  ["1 kg Ayam", "2 pack Roti", "2 Milk", "500 g Bawang", "2 Telur", "3 pcs Telur"]);
assert.deepEqual(show("Sardin 425g\nMilo 1.5l"), ["Sardin 425g", "Milo 1.5l"]); // which size, not how much
// headings, chat names, formatting, emojis, things that aren't items
assert.deepEqual(show("*Barang dapur:*\nSayur: bayam, kangkung\n🥛 susu\n---\nhttps://x.my/a\n28/12/2026"),
  ["Bayam", "Kangkung", "Susu"]);
assert.deepEqual(show("[28/12/2026, 10:15\u202fPM] Aina: susu\n\u200e[28/12/26, 22:15:03] Mak: 2 roti\n28/12/2026, 10:16 pm - Abah: ikan"),
  ["Susu", "2 Roti", "Ikan"]);
// notes
assert.deepEqual(show("susu (yang biru, 1L)\nroti: gardenia sahaja"), ["Susu (yang biru, 1L)", "Roti (gardenia sahaja)"]);
// repeats: amounts add up, a bare repeat changes nothing, different units stay apart
assert.deepEqual(show("2 milk\nMilk\n3 milks\nayam\n2 kg ayam\n3 ayam"), ["5 Milk", "2 kg Ayam", "3 Ayam"]);
// names the household uses keep their spelling, brackets and numbers
assert.deepEqual(show("eggs (30)\n2 apple\n7 up", ["Eggs (30)", "Apples", "7 Up"]), ["Eggs (30)", "2 Apples", "7 Up"]);
assert.deepEqual(show("牛奶\n2 鸡蛋"), ["牛奶", "2 鸡蛋"]);
assert.deepEqual(show(""), []);
assert.deepEqual(show(" \n--\n12"), []);

const row = (quantity: number, unit: string | null = null, note: string | null = null) => ({ quantity, unit, note });
assert.deepEqual(foldInto(row(1), row(3)), { quantity: 3 });
assert.deepEqual(foldInto(row(3), row(1)), {});
assert.deepEqual(foldInto(row(1), row(1)), {}); // pasted twice
assert.deepEqual(foldInto(row(1, "kg"), row(3)), {}); // can't be compared
assert.deepEqual(foldInto(row(1), row(1, null, "blue")), { note: "blue" });
assert.deepEqual(foldInto(row(1, null, "red"), row(1, null, "blue")), {});

// pasted under a name that was merged: written as the one that was kept, once
const milk = [{ name: "Susu formula", count: 3, aka: ["Susu aydan"] }];
assert.deepEqual(parseList("2 susu aydan\nsusu formula\nroti", milk).map((i) => [i.name, i.quantity]), [["Susu formula", 2], ["Roti", 1]]);

// copying a trip that bought one item under two names, merged since
const bought = (name: string, quantity: number, unit: string | null = null, note: string | null = null) => ({ name, quantity, unit, note });
assert.deepEqual(combineSame([bought("Susu formula", 1), bought("Roti", 1), bought("Susu Formula", 2, null, "900g"), bought("Susu formula", 1, "pack")]),
  [bought("Susu formula", 3, null, "900g"), bought("Roti", 1), bought("Susu formula", 1, "pack")]);

console.log("entry tests passed");
