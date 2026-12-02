// Items sold by weight (loose onions, chillies, meat). A receipt line with unit "kg" has its weight
// in `quantity` and the price per kg in `unit_price`; everything else is priced per item.

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/**
 * Weight typed from the price sticker, in kg: "0.385", "0,385", "0.385kg", "385g", "385 gm".
 * A bare number is kg. Returns null for anything that isn't a usable weight.
 */
export function parseWeight(input: string): number | null {
  const m = input.trim().toLowerCase().replace(",", ".").match(/^(\d*\.?\d+)\s*(kg|g|gm|gram|grams)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const kg = m[2] && m[2] !== "kg" ? n / 1000 : n;
  return kg > 0 && kg < 1000 ? round(kg, 3) : null;
}

/** Price per kg from what was paid and the weight. */
export function perKg(lineTotal: number, kg: number): number {
  return round(lineTotal / kg, 2);
}

/** "0.385 kg", "1.2 kg", "385 g" stays readable as kg for comparison */
export function formatWeight(kg: number | string): string {
  return `${Number(Number(kg).toFixed(3))} kg`;
}
