const rm = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });

export function money(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  return rm.format(Number(n));
}

export function qty(n: number | string): string {
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, "");
}

export function shortDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
}
