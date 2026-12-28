const rm = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });

export function money(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  return rm.format(Number(n));
}

const rmWhole = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", maximumFractionDigits: 0 });

/** Without ".00" when it's a whole amount: "RM 800", "RM 812.50". For budgets and estimates. */
export function moneyShort(n: number): string {
  return Number.isInteger(n) ? rmWhole.format(n) : rm.format(n);
}

export function qty(n: number | string): string {
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, "");
}

export function shortDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
}
