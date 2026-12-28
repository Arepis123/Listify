/** Text size / row spacing for list items (planning and shopping). Saved per device in a cookie, like the theme. */
export type ListSize = "compact" | "default" | "large";
export const LIST_SIZE_COOKIE = "list_size";

export function parseListSize(v: string | undefined): ListSize {
  return v === "compact" || v === "large" ? v : "default";
}

/**
 * Classes per size. Shopping rows: row / text / check. note: an item's note, under its name.
 * Planning rows: planRow (padding), icon (tag + remove buttons), step (−/+ buttons), qty (number);
 * the buttons shrink too, since they set the planning row's height.
 */
export const LIST_SIZE_STYLES: Record<ListSize, {
  row: string; text: string; note: string; check: string; planRow: string; icon: string; step: string; qty: string;
}> = {
  compact: { row: "gap-2.5 py-2", text: "text-sm", note: "text-xs", check: "size-4 rounded-[4px]",
    planRow: "py-1", icon: "size-8", step: "size-7", qty: "min-w-7 text-xs" },
  default: { row: "gap-3 py-3.5", text: "text-base", note: "text-sm", check: "size-5 rounded-md",
    planRow: "py-2", icon: "size-10", step: "size-8", qty: "min-w-8 text-sm" },
  large: { row: "gap-3.5 py-4", text: "text-lg", note: "text-base", check: "size-6 rounded-md",
    planRow: "py-2.5", icon: "size-11", step: "size-9", qty: "min-w-9 text-base" },
};
