// Category order per store (store_layouts). A list planned for a store with its own order is
// grouped that way; otherwise the household's default order (categories.position) is used.
import type { Category } from "./types";

/**
 * Categories in a store's order: the ones it lists first (as listed), then any it doesn't
 * (added since, or never placed) in the default order. Unknown / deleted ids are ignored.
 * @param categories in the default order
 * @param order the store's category ids, or null for the default
 */
export function orderForStore<C extends Pick<Category, "id">>(categories: C[], order: string[] | null | undefined): C[] {
  if (!order?.length) return categories;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const first = order.map((id) => byId.get(id)).filter((c): c is C => !!c);
  const placed = new Set(first.map((c) => c.id));
  return [...first, ...categories.filter((c) => !placed.has(c.id))];
}
