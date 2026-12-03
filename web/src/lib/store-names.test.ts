// Run: npx tsx src/lib/store-names.test.ts
import assert from "node:assert/strict";
import { pickStore, storeKey, tidyStoreName } from "./store-names";

// tidy: registration words and numbers go, capitals become normal, acronyms stay
assert.equal(tidyStoreName("LOTUS'S STORES (MALAYSIA) SDN BHD"), "Lotus's");
assert.equal(tidyStoreName("JIMART SUPERMARKET SDN BHD (123456-A)"), "Jimart Supermarket");
assert.equal(tidyStoreName("99 SPEEDMART SDN. BHD."), "99 Speedmart");
assert.equal(tidyStoreName("MYDIN MOHAMED HOLDINGS BHD"), "Mydin Mohamed");
assert.equal(tidyStoreName("AEON CO. (M) BHD"), "AEON Co");
assert.equal(tidyStoreName("NSK TRADE CITY"), "NSK Trade City");
assert.equal(tidyStoreName("KEDAI RUNCIT AH SENG"), "Kedai Runcit Ah Seng");
assert.equal(tidyStoreName("THE MINI MART"), "The Mini Mart");
assert.equal(tidyStoreName("SDN BHD"), null);
assert.equal(tidyStoreName(null), null);
assert.equal(storeKey("JIMART  SUPERMARKET"), storeKey("Jimart Supermarket"));

// 1. nothing known yet: the printed name, tidied; the printed line is kept for learning
let p = pickStore({ store_name: "JIMART SUPERMARKET SDN BHD", header: ["JIMART SUPERMARKET SDN BHD"] }, [], new Map());
assert.deepEqual(p, { name: "Jimart Supermarket", raw: "JIMART SUPERMARKET SDN BHD" });

// 2. a store the household already uses, anywhere in the header: their spelling
p = pickStore({ store_name: "JIMART SUPERMARKET SDN BHD", header: ["JIMART SUPERMARKET SDN BHD"] }, ["Lotus's", "Jimart"], new Map());
assert.equal(p.name, "Jimart");
p = pickStore({ store_name: "WELCOME", header: ["THANKS", "LOTUS'S STORES (MALAYSIA) SDN BHD"] }, ["AEON", "Lotus's"], new Map());
assert.equal(p.name, "Lotus's");
// whole words only: "Giant" isn't found inside "GIANTS"; the longest known name wins
assert.equal(pickStore({ store_name: "GIANTS BAKERY", header: [] }, ["Giant"], new Map()).name, "Giants Bakery");
assert.equal(pickStore({ store_name: "JAYA GROCER", header: [] }, ["Jaya", "Jaya Grocer"], new Map()).name, "Jaya Grocer");

// 3. a correction learned before beats everything
p = pickStore({ store_name: "JIMART SUPERMARKET SDN BHD", header: ["JIMART SUPERMARKET SDN BHD"] },
  ["Jimart Supermarket"], new Map([[storeKey("JIMART SUPERMARKET SDN BHD"), "Jimart Kajang"]]));
assert.deepEqual(p, { name: "Jimart Kajang", raw: "JIMART SUPERMARKET SDN BHD" });

// older reader (no header): the store line alone still works
assert.equal(pickStore({ store_name: "99 SPEEDMART SDN BHD" }, [], new Map()).name, "99 Speedmart");
assert.deepEqual(pickStore({ store_name: null }, ["AEON"], new Map()), { name: null, raw: null });

console.log("store-names tests passed");
