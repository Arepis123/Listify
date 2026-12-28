// What the spreadsheet from Settings → Export contains: everything the household spent, every
// item bought with its price, and every list. Newest first on each sheet.
import { UNCATEGORISED } from "./categories";
import { type Expense, type SpendReceipt, UNKNOWN_STORE, fromExpense, localDate, receiptAmount, receiptDate } from "./spending";
import type { ListItem, ListStatus } from "./types";
import type { Sheet } from "./xlsx";

export type ExportReceipt = Omit<SpendReceipt, "receipt_lines"> & {
  receipt_lines: (SpendReceipt["receipt_lines"][number] & { quantity: number; unit: string | null; unit_price: number | null })[];
};

export interface ExportList {
  title: string;
  status: ListStatus;
  store_name: string | null;
  created_at: string;
  completed_at: string | null;
  list_items: Pick<ListItem, "name" | "quantity" | "unit" | "note" | "category_id" | "checked" | "line_total" | "position">[];
}

const STATUS: Record<ListStatus, string> = { planning: "Planning", shopping: "Shopping", done: "Done" };
const num = (n: number | string | null) => (n === null ? null : Number(n));

/** @param categories category id -> name */
export function exportSheets(data: { receipts: ExportReceipt[]; expenses: Expense[]; lists: ExportList[] }, categories: Map<string, string>): Sheet[] {
  const category = (id: string | null | undefined) => (id && categories.get(id)) || UNCATEGORISED.name;
  const store = (r: SpendReceipt) => (r.store_name || r.lists?.store_name || "").trim() || UNKNOWN_STORE;
  const newest = <T extends SpendReceipt>(rows: T[]) => rows.map((r) => ({ r, date: receiptDate(r) ?? "" })).sort((a, b) => b.date.localeCompare(a.date));

  return [
    {
      name: "Spending",
      columns: [
        { title: "Date", width: 13, type: "date" }, { title: "Store or place", width: 26 },
        { title: "Amount (RM)", width: 14, type: "money" }, { title: "Receipt", width: 10 },
        { title: "Category", width: 20 }, { title: "List", width: 28 },
      ],
      // the same amounts and dates as the Spending page. A receipt covers several categories: see its items
      rows: newest<SpendReceipt>([...data.receipts, ...data.expenses.map(fromExpense)]).map(({ r, date }) => [
        date, store(r), receiptAmount(r), r.manual ? "No" : "Yes",
        r.manual ? category(r.receipt_lines[0].list_items?.category_id) : null, r.lists?.title ?? null,
      ]),
    },
    {
      name: "Items bought",
      columns: [
        { title: "Date", width: 13, type: "date" }, { title: "Store", width: 26 }, { title: "Item", width: 32 },
        { title: "Category", width: 20 }, { title: "Quantity", width: 10 }, { title: "Unit", width: 8 },
        { title: "Price each (RM)", width: 16, type: "money" }, { title: "Total (RM)", width: 12, type: "money" },
        { title: "On the receipt", width: 34 }, { title: "List", width: 28 },
      ],
      rows: newest(data.receipts).flatMap(({ r, date }) => r.receipt_lines.filter((l) => !l.excluded).map((l) => [
        date, store(r), (l.item_name || l.raw_name).trim(), l.is_discount ? "Discount" : category(l.list_items?.category_id),
        num(l.quantity), l.unit, num(l.unit_price), num(l.line_total), l.raw_name, r.lists?.title ?? null,
      ])),
    },
    {
      name: "Lists",
      columns: [
        { title: "Date", width: 13, type: "date" }, { title: "List", width: 28 }, { title: "Status", width: 11 },
        { title: "Store", width: 22 }, { title: "Item", width: 32 }, { title: "Quantity", width: 10 }, { title: "Unit", width: 8 },
        { title: "Note", width: 28 }, { title: "Category", width: 20 }, { title: "Ticked", width: 9 },
        { title: "Paid (RM)", width: 12, type: "money" },
      ],
      // the day it was finished or, until then, made (like on the Lists page)
      rows: data.lists.map((l) => ({ l, date: localDate(l.completed_at ?? l.created_at) })).sort((a, b) => b.date.localeCompare(a.date)).flatMap(({ l, date }) => {
        const about = [date, l.title, STATUS[l.status], l.store_name];
        if (!l.list_items.length) return [about];
        return [...l.list_items].sort((a, b) => a.position - b.position).map((i) => [
          ...about, i.name, num(i.quantity), i.unit, i.note, category(i.category_id), i.checked ? "Yes" : "No", num(i.line_total),
        ]);
      }),
    },
  ];
}
