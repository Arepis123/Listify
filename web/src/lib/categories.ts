import type { Category } from "./types";

/** Built-in category keys. Each household gets these as starter rows (see the
 *  household_categories migration) and can rename, reorder, delete or add more. */
export type CategoryId =
  | "produce" | "meat" | "dairy" | "frozen" | "bakery" | "pantry"
  | "snacks" | "drinks" | "household" | "personal" | "baby" | "other";

/** Shown for items with no category (never set, or its category was deleted) */
export const UNCATEGORISED = { name: "No category" } as const;

/** Household category for a newly added item name, by keyword guess. */
export function guessCategoryFor(name: string, categories: Category[]): Category | null {
  const slug = guessCategory(name);
  return categories.find((c) => c.slug === slug) ?? null;
}

/** English + Malay keywords. The longest matching keyword wins, so
 *  "coconut milk" → pantry beats "milk" → dairy. */
const KEYWORDS: Record<Exclude<CategoryId, "other">, string[]> = {
  produce: [
    "fruit", "buah", "veg", "sayur", "apple", "epal", "banana", "pisang", "orange", "oren", "limau",
    "lime", "lemon", "grape", "anggur", "mango", "mangga", "papaya", "betik", "watermelon", "tembikai",
    "pineapple", "nanas", "durian", "guava", "jambu", "pear", "strawberr", "kiwi", "avocado",
    "tomato", "tomat", "potato", "kentang", "onion", "bawang", "garlic", "ginger", "halia", "chili",
    "chilli", "cili", "carrot", "lobak", "cabbage", "kobis", "kubis", "spinach", "bayam", "kangkung",
    "sawi", "choy", "lettuce", "salad", "cucumber", "timun", "brinjal", "terung", "okra", "bendi",
    "long bean", "kacang panjang", "broccoli", "brokoli", "cauliflower", "corn", "jagung", "mushroom",
    "cendawan", "pumpkin", "labu", "lemongrass", "serai", "pandan", "coriander", "ketumbar daun",
    "daun", "celery", "eggplant", "sweet corn", "spring onion", "daun bawang", "bean sprout", "taugeh", "keledek", "sweet potato",
  ],
  meat: [
    "meat", "daging", "chicken", "ayam", "beef", "lembu", "mutton", "kambing", "lamb", "duck", "itik",
    "fish", "ikan", "prawn", "udang", "shrimp", "squid", "sotong", "crab", "ketam", "clam", "kerang",
    "lala", "salmon", "tuna steak", "kembung", "bawal", "siakap", "mince", "kisar", "wing", "drumstick",
    "breast", "thigh", "fillet", "seafood",
  ],
  dairy: [
    "milk", "susu", "dutch lady", "farm fresh", "goodday", "yogurt", "yoghurt", "yakult", "cheese",
    "keju", "butter", "mentega", "cream", "egg", "telur", "tofu", "tauhu", "tempeh", "tempe",
    "fresh noodle", "mee kuning", "kuey teow", "margarine", "planta", "dairy",
  ],
  frozen: [
    "frozen", "beku", "ice cream", "aiskrim", "nugget", "sausage", "sosej", "fries", "fishball",
    "fish ball", "bebola", "frozen pea", "paratha", "roti canai", "dumpling", "ramly", "burger patty",
    "ais", "ice",
  ],
  bakery: [
    "bread", "roti", "gardenia", "massimo", "bun", "croissant", "cake", "kek", "cereal", "oat",
    "granola", "jam", "kaya", "peanut butter", "nutella", "honey", "madu", "biscuit",
  ],
  pantry: [
    "rice", "beras", "nasi", "flour", "tepung", "sugar", "gula", "salt", "garam", "oil", "minyak",
    "sauce", "sos", "kicap", "soy", "oyster", "vinegar", "cuka", "spice", "rempah", "curry", "kari",
    "pepper", "lada", "noodle", "mee", "maggi", "pasta", "spaghetti", "bihun", "vermicelli", "can",
    "tin", "sardin", "sardine", "baked bean", "tuna", "coconut milk", "santan", "kara", "belacan",
    "ikan bilis", "anchov", "dried", "kering", "stock", "kiub", "cube", "ketchup", "mayo",
    "cooking", "masak", "chicken stock", "fish sauce", "chicken powder", "serbuk", "bean", "kacang", "lentil", "dhal", "dal", "sambal", "paste", "perencah",
  ],
  snacks: [
    "snack", "chip", "kerepek", "cracker", "keropok", "chocolate", "coklat", "kitkat", "candy",
    "gula-gula", "sweet", "gummy", "nut", "popcorn", "mamee", "twisties", "lays", "pringles",
    "jajan", "wafer", "cookie",
  ],
  drinks: [
    "drink", "minuman", "water", "air", "mineral", "juice", "jus", "coffee", "kopi", "nescafe",
    "tea", "teh", "boh", "milo", "ovaltine", "soda", "cola", "coke", "pepsi", "100plus", "sprite",
    "f&n", "syrup", "sirap", "cordial", "isotonic", "nescafe", "vitagen",
  ],
  household: [
    "detergent", "dynamo", "breeze", "softener", "softlan", "dish", "pinggan", "sunlight", "bleach",
    "clorox", "floor", "lantai", "cleaner", "pencuci", "tissue", "tisu", "toilet roll", "kitchen towel",
    "garbage", "sampah", "trash bag", "foil", "cling", "wrap", "sponge", "span", "battery", "bateri",
    "bulb", "mentol", "insect", "ridsect", "shieldtox", "ubat nyamuk", "mosquito", "air freshener",
    "glad", "dettol", "lysol", "baygon", "matches", "mancis", "candle", "lilin",
  ],
  personal: [
    "shampoo", "syampu", "conditioner", "soap", "sabun", "body wash", "toothpaste", "ubat gigi",
    "colgate", "darlie", "toothbrush", "berus gigi", "floss", "mouthwash", "deodorant", "lotion",
    "sunscreen", "pad", "tuala wanita", "razor", "pisau cukur", "cotton", "kapas", "face wash",
    "cleanser", "panadol", "vitamin", "plaster", "sanitizer", "mask",
  ],
  baby: [
    "baby", "bayi", "diaper", "lampin", "pampers", "mamypoko", "drypers", "wipes", "formula",
    "dumex", "enfa", "similac", "cat", "kucing", "dog", "anjing", "pet", "whiskas", "friskies",
    "litter", "pasir kucing",
  ],
};

const MATCHERS = Object.entries(KEYWORDS).flatMap(([cat, words]) =>
  words.map((w) => ({
    cat: cat as CategoryId,
    // product-form words ("nugget", "frozen") beat the meat they're made of
    len: w.length + (cat === "frozen" ? 3 : 0),
    // match at a word start; allow plural/suffix after it ("apples", "nuggets")
    re: new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"),
  })));

/** Best-guess category for a free-text item name ("2 ayam", "Dutch Lady UHT"). */
export function guessCategory(name: string): CategoryId {
  const s = name.toLowerCase();
  let best: { cat: CategoryId; len: number } | null = null;
  for (const m of MATCHERS) {
    if ((!best || m.len > best.len) && m.re.test(s)) best = m;
  }
  return best?.cat ?? "other";
}
