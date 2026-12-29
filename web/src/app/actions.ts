"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireHousehold, setActiveHousehold } from "@/lib/household";
import { defaultListBase, uniqueListName } from "@/lib/list-name";
import { pastTrips } from "@/lib/lists";
import { listMessage, notifyHousehold } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Category, List, Receipt } from "@/lib/types";
import { deleteHouseholdExports } from "@/lib/export-job";
import { deleteHouseholdPhotos, deletePhotos, uploadTargets } from "@/lib/photos";
import { combineSame, foldInto } from "@/lib/entry";
import { itemKey } from "@/lib/item-names";
import { guessCategoryFor } from "@/lib/categories";
import { alertLevel, parseAmount } from "@/lib/budget";
import { checkBudget } from "@/lib/budget-alert";
import { hasSeenMonth, monthSeen, noteMonth } from "@/lib/month-note";
import { isDay } from "@/lib/shop-day";
import { localDate, receiptDate } from "@/lib/spending";
import { loadMonthSpent } from "@/lib/spending-data";
import { UPDATES } from "@/lib/whats-new";

export type FormState = { error?: string; ok?: string } | undefined;

// ---------- onboarding ----------

/** Where the welcome tour may continue to (never an outside address). */
const TOUR_NEXT = new Set(["/", "/onboarding", "/settings/guide"]);

/** Welcome tour: Skip / Get started. Remembered on the account, so other devices skip it too. */
export async function finishTour(form: FormData) {
  const supabase = await createClient();
  const next = String(form.get("next") ?? "/");
  // to someone new everything is new, so there's no "What's new" to tell them (a replay from the
  // guide says nothing about that)
  const news = next === "/settings/guide" ? {} : { news_seen: UPDATES[0]?.date };
  await supabase.auth.updateUser({ data: { tour_seen: true, ...news } });
  redirect(TOUR_NEXT.has(next) ? next : "/");
}

/** "What's new" was opened or closed. Remembered on the account, up to the update that was shown. */
export async function markNewsSeen(date: string) {
  if (!UPDATES.some((u) => u.date === date)) return;
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ data: { news_seen: date } });
  if (!error) revalidatePath("/");
}

/** The note about last month was closed, or that month was opened. Remembered on the account, per household. */
export async function markMonthSeen(month: string, householdId: string) {
  if (month !== noteMonth(localDate(new Date().toISOString()))) return;
  const { supabase, households } = await requireHousehold();
  if (!households.some((h) => h.id === householdId)) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || hasSeenMonth(user.user_metadata, month, householdId)) return;
  const { error } = await supabase.auth.updateUser({ data: monthSeen(user.user_metadata, month, householdId) });
  if (!error) revalidatePath("/");
}

export async function createHousehold(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data: hid, error } = await supabase.rpc("create_household", {
    p_name: String(form.get("name") ?? "").trim() || "Home",
    p_display_name: String(form.get("display_name") ?? "").trim(),
  });
  if (error) return { error: error.message };
  await setActiveHousehold(hid as string);
  redirect("/");
}

/** join_household returns nothing for a wrong code, so that the try is still counted (10 an hour). */
const WRONG_CODE = "That code doesn't match any household";

export async function joinHousehold(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data: hid, error } = await supabase.rpc("join_household", {
    p_code: String(form.get("code") ?? ""),
    p_display_name: String(form.get("display_name") ?? "").trim(),
  });
  if (error) return { error: error.message };
  if (!hid) return { error: WRONG_CODE };
  await setActiveHousehold(hid as string);
  redirect("/");
}

// ---------- multiple households ----------

/** Settings → "Join another household": keeps the current one, switches to the new one. */
export async function joinAnotherHousehold(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, household, displayName } = await requireHousehold();
  const code = String(form.get("code") ?? "").trim();
  if (!code) return { error: "Enter the invite code" };
  const { data: hid, error } = await supabase.rpc("join_household", {
    p_code: code,
    p_display_name: displayName, // same name as in the current household; editable after
  });
  if (error) return { error: error.message };
  if (!hid) return { error: WRONG_CODE };
  if (hid === household.id) return { error: `You're already in ${household.name}` };
  // already a member of that one too? joining is a no-op, so this just switches to it
  await setActiveHousehold(hid as string);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Show another of your households on this device, staying where you are. */
export async function showHousehold(householdId: string) {
  const { households } = await requireHousehold();
  if (!households.some((h) => h.id === householdId)) throw new Error("Not a member of that household");
  await setActiveHousehold(householdId);
  revalidatePath("/", "layout");
}

/** Settings → tap another household to show it on this device. */
export async function switchHousehold(householdId: string) {
  await showHousehold(householdId);
  redirect("/");
}

/** Open (creating the first time) this person's private space and show it on this device. */
export async function openPersonalSpace() {
  const { supabase, displayName } = await requireHousehold();
  const { data: hid, error } = await supabase.rpc("open_personal_household", { p_display_name: displayName });
  if (error) throw new Error(error.message);
  await setActiveHousehold(hid as string);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Settings → Leave household. The last member leaving deletes the household and its data. */
export async function leaveHousehold(householdId: string): Promise<FormState> {
  const { supabase, households } = await requireHousehold();
  if (!households.some((h) => h.id === householdId)) return { error: "You're not in that household" };

  const { count } = await supabase
    .from("household_members")
    .select("*", { count: "exact", head: true })
    .eq("household_id", householdId);
  if (count === 1) {
    // last one out: delete receipt photos while we still have access (rows go by cascade)
    await deleteHouseholdPhotos(supabase, householdId);
    await deleteHouseholdExports(householdId);
  }

  const { error } = await supabase.rpc("leave_household", { p_household: householdId });
  if (error) return { error: error.message };

  // show another household on this device (or onboarding if none are left)
  const next = households.find((h) => h.id !== householdId);
  if (next) await setActiveHousehold(next.id);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Settings → Members: owner removes someone from the active household. */
export async function removeMember(memberUserId: string): Promise<FormState> {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.rpc("remove_member", { p_household: household.id, p_user: memberUserId });
  if (error) return { error: error.message };
  revalidatePath("/settings");
  return { ok: "Removed" };
}

/** Settings → Members: owner hands ownership to another member (and becomes a member). */
export async function makeOwner(memberUserId: string): Promise<FormState> {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.rpc("transfer_ownership", { p_household: household.id, p_user: memberUserId });
  if (error) return { error: error.message };
  revalidatePath("/settings");
  return { ok: "Ownership transferred" };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// ---------- lists ----------

/**
 * Lists page → + → New list: the name given, or "Groceries 3 Dec 26" (or "… - 2" when this
 * household already has one by that name), the store it's for and the day (both optional). Returns
 * the new list's id for the page to open; no redirect() here, since that's delivered as a thrown
 * error the caller would take for a failure.
 */
export async function createList(title = "", store = "", day = ""): Promise<{ id: string } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  let name = title.trim().slice(0, 120);
  if (!name) {
    const base = defaultListBase();
    const { data: same } = await supabase.from("lists").select("title")
      .eq("household_id", household.id).ilike("title", `${base}%`);
    name = uniqueListName(base, (same ?? []).map((l) => l.title as string));
  }
  const { data, error } = await supabase.from("lists")
    .insert({ household_id: household.id, title: name, store_name: store.trim().slice(0, 40) || null, ...(isDay(day) && { shop_on: day }) })
    .select("id").single();
  if (error) return { error: error.message };
  revalidatePath("/");
  return { id: data.id as string };
}

/**
 * Start a new plan from a past trip: what was bought (same amounts, notes and categories),
 * unticked and in planning mode. A trip with nothing ticked copies every item instead.
 */
export async function duplicateList(listId: string): Promise<{ id: string } | { error: string }> {
  const { supabase, household, userId } = await requireHousehold();
  const [{ data: list }, { data: items }] = await Promise.all([
    supabase.from("lists").select("title").eq("id", listId).eq("household_id", household.id).maybeSingle(),
    supabase.from("list_items").select("name, quantity, unit, note, category_id, checked")
      .eq("list_id", listId).order("position"),
  ]);
  if (!list) return { error: "List not found" };
  const bought = (items ?? []).filter((i) => i.checked);
  const copy = combineSame(bought.length ? bought : (items ?? []));

  const { data, error } = await supabase
    .from("lists")
    .insert({ household_id: household.id, title: `${list.title} (copy)`.slice(0, 120) })
    .select("id")
    .single();
  if (error) return { error: error.message };
  if (copy.length) {
    const { error: e2 } = await supabase.from("list_items").insert(
      copy.map((i, position) => ({
        list_id: data.id, name: i.name, quantity: i.quantity, unit: i.unit, note: i.note,
        category_id: i.category_id, position,
      })),
    );
    if (e2) {
      await supabase.from("lists").delete().eq("id", data.id);
      return { error: e2.message };
    }
  }
  revalidatePath("/");
  // tell the rest of the household (best effort)
  const { data: me } = await supabase.from("household_members").select("display_name")
    .eq("household_id", household.id).eq("user_id", userId).maybeSingle();
  const msg = listMessage({ id: data.id, title: `${list.title} (copy)`.slice(0, 120) }, (me?.display_name as string | undefined) ?? "",
    { created: true, added: copy.map((i) => i.name as string), edited: [], removed: [] });
  if (msg) await notifyHousehold(createAdminClient(), household.id, msg, { kind: "lists", exceptUserId: userId });
  // no redirect() here: it's delivered as a thrown error, which the caller would take for a failure
  return { id: data.id };
}

/**
 * Items still unticked on a trip weren't bought: move the ones picked to a list for next time,
 * either a new one (no toListId) or one still being planned or shopped. They keep their amounts,
 * notes and categories, and leave the trip, which keeps only what was bought. An item already on
 * that list gets no second row: the list keeps the larger amount (it may have been re-added by
 * hand already, so adding the two up could double it), and takes the note if it had none. Returns the list for the page to open.
 */
export async function moveUnboughtItems(fromListId: string, itemIds: string[], toListId?: string):
  Promise<{ id: string; title: string; moved: number; already: string[] } | { error: string }> {
  const { supabase, household, userId } = await requireHousehold();
  if (!itemIds.length) return { error: "No items picked" };
  if (toListId === fromListId) return { error: "Pick another list" };
  const { data: items } = await supabase.from("list_items")
    .select("id, name, quantity, unit, note, category_id")
    .eq("list_id", fromListId).eq("household_id", household.id).eq("checked", false)
    .in("id", itemIds).order("position");
  // ticked by someone else meanwhile, or already moved from another phone
  if (!items?.length) return { error: "These items are no longer on the trip." };

  let target: { id: string; title: string };
  let onTarget: { id: string; name: string; quantity: number; unit: string | null; note: string | null; position: number }[] = [];
  if (toListId) {
    const [{ data: list }, { data: rows }] = await Promise.all([
      supabase.from("lists").select("id, title, status").eq("id", toListId).eq("household_id", household.id).maybeSingle(),
      supabase.from("list_items").select("id, name, quantity, unit, note, position").eq("list_id", toListId),
    ]);
    if (!list || list.status === "done") return { error: "That list has been finished or deleted." };
    target = { id: list.id as string, title: list.title as string };
    onTarget = rows ?? [];
  } else {
    const base = defaultListBase();
    const { data: same } = await supabase.from("lists").select("title")
      .eq("household_id", household.id).ilike("title", `${base}%`);
    const title = uniqueListName(base, (same ?? []).map((l) => l.title as string));
    const { data, error } = await supabase.from("lists")
      .insert({ household_id: household.id, title }).select("id").single();
    if (error) return { error: error.message };
    target = { id: data.id as string, title };
  }

  const byKey = new Map(onTarget.map((r) => [itemKey(r.name), r]));
  const fresh: typeof items = [];
  const changed: { id: string; name: string; patch: ReturnType<typeof foldInto> }[] = [];
  const already: string[] = [];
  for (const i of items) {
    const same = byKey.get(itemKey(i.name));
    if (!same) {
      // twice on the trip itself (added under two names, merged since)
      const twin = fresh.find((f) => itemKey(f.name) === itemKey(i.name) && (f.unit ?? null) === (i.unit ?? null));
      if (twin) Object.assign(twin, foldInto(twin, i));
      else fresh.push(i);
      continue;
    }
    already.push(same.name);
    const patch = foldInto(same, i);
    if (Object.keys(patch).length) changed.push({ id: same.id, name: same.name, patch });
  }
  const nextPos = Math.max(0, ...onTarget.map((r) => r.position)) + (onTarget.length ? 1 : 0);
  if (fresh.length) {
    const { error } = await supabase.from("list_items").insert(
      fresh.map((i, n) => ({
        list_id: target.id, name: i.name, quantity: i.quantity, unit: i.unit, note: i.note,
        category_id: i.category_id, position: nextPos + n,
      })),
    );
    if (error) {
      if (!toListId) await supabase.from("lists").delete().eq("id", target.id);
      return { error: error.message };
    }
  }
  await Promise.all(changed.map((c) => supabase.from("list_items").update(c.patch).eq("id", c.id)));
  // they're on the other list now. If this fails they stay on the trip as well: nothing is lost
  await supabase.from("list_items").delete().in("id", items.map((i) => i.id));
  revalidatePath("/");

  // tell the rest of the household (best effort)
  const { data: me } = await supabase.from("household_members").select("display_name")
    .eq("household_id", household.id).eq("user_id", userId).maybeSingle();
  const msg = listMessage(target, (me?.display_name as string | undefined) ?? "", {
    created: !toListId, added: fresh.map((i) => i.name as string), edited: changed.map((c) => c.name), removed: [],
  });
  if (msg) await notifyHousehold(createAdminClient(), household.id, msg, { kind: "lists", exceptUserId: userId });
  return { id: target.id, title: target.title, moved: items.length, already };
}

/**
 * "Scan a receipt" without a list (an unplanned trip): the trip is created when its photo is
 * picked, named like any unnamed list. Confirming the receipt fills it with what was bought and
 * moves it to Past trips.
 */
export async function startTripFromReceipt(): Promise<{ list: List } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  const base = defaultListBase();
  const { data: same } = await supabase.from("lists").select("title")
    .eq("household_id", household.id).ilike("title", `${base}%`);
  const title = uniqueListName(base, (same ?? []).map((l) => l.title as string));
  const { data, error } = await supabase.from("lists")
    .insert({ household_id: household.id, title, status: "shopping" })
    .select("*").single();
  if (error) return { error: error.message };
  revalidatePath("/");
  return { list: data as List };
}

/**
 * After confirming a receipt: give the items it added to the list (lines that weren't on it) a
 * category: the one this household last gave that item ("Apples" -> Fruit & Veg), else the
 * keyword guess used when adding items. Items already on the list keep whatever they had.
 */
export async function categoriseReceiptItems(receiptId: string, lineIds: string[]): Promise<void> {
  if (!lineIds.length) return;
  const { supabase, household } = await requireHousehold();
  const { data: lines } = await supabase.from("receipt_lines").select("matched_item_id")
    .eq("receipt_id", receiptId).in("id", lineIds.slice(0, 500));
  const ids = (lines ?? []).map((l) => l.matched_item_id as string | null).filter((id): id is string => !!id);
  if (!ids.length) return;
  const [{ data: items }, { data: categories }, { data: history }] = await Promise.all([
    supabase.from("list_items").select("id, name").in("id", ids).is("category_id", null),
    supabase.from("categories").select("*").eq("household_id", household.id),
    supabase.from("list_items").select("name, category_id").eq("household_id", household.id)
      .not("category_id", "is", null).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (!items?.length) return;
  const known = new Map<string, string>();
  for (const h of history ?? []) {
    const k = itemKey(h.name as string);
    if (!known.has(k)) known.set(k, h.category_id as string);
  }
  const byCategory = new Map<string, string[]>();
  for (const it of items) {
    const cat = known.get(itemKey(it.name as string)) ?? guessCategoryFor(it.name as string, (categories ?? []) as Category[])?.id;
    if (cat) byCategory.set(cat, [...(byCategory.get(cat) ?? []), it.id as string]);
  }
  await Promise.all([...byCategory].map(([category_id, itemIds]) =>
    supabase.from("list_items").update({ category_id }).in("id", itemIds)));
}

// ---------- merging items ----------

/**
 * Prices → Merge items: names that are the same item become one, called `keep` (one of them).
 * Everything saved under the others moves to it, and typing one of them later gives `keep` too.
 */
export async function mergeItems(names: string[], keep: string): Promise<{ ok: true } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  if (names.length < 2 || names.length > 100 || !names.includes(keep)) return { error: "Pick at least two items." };
  const { error } = await supabase.rpc("merge_items", { p_household: household.id, p_names: names, p_keep: keep });
  if (error) {
    return { error: error.message === "already merged"
      ? "One of them was just merged on another phone. Check the names and try again." : error.message };
  }
  revalidatePath("/", "layout"); // Lists, Prices and Spending
  return { ok: true };
}

/** Undo a merge for one name: what was saved under it goes back to being called that. */
export async function separateItem(fromKey: string): Promise<{ ok: true } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.rpc("separate_item", { p_household: household.id, p_from_key: fromKey });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- budget ----------

/**
 * Spending → Monthly budget: the amount from this month on (null: no budget from this month on).
 * Earlier months keep the budget they had. Any member can change it.
 */
export async function setBudget(amount: string | null): Promise<{ ok: true } | { error: string }> {
  const { supabase, household, userId } = await requireHousehold();
  const value = amount === null ? null : parseAmount(amount);
  if (amount !== null && value === null) return { error: "Enter an amount, for example 800." };
  const month = localDate(new Date().toISOString()).slice(0, 7);
  const { error } = await supabase.from("budgets").upsert({
    household_id: household.id, month: `${month}-01`, amount: value,
    updated_by: userId, updated_at: new Date().toISOString(),
  });
  if (error) return { error: error.message };
  // raised: a level that's no longer reached can be notified again when it is
  const level = value === null ? null : alertLevel(await loadMonthSpent(supabase, household.id, month), value);
  await createAdminClient().from("budget_alerts").delete()
    .eq("household_id", household.id).eq("month", `${month}-01`).gt("level", level ?? 0);
  revalidatePath("/spending");
  return { ok: true };
}

/**
 * Spending → Add spending without a receipt (or change one, with its id). Returns what to tell the
 * person when it takes the month to 80% or 100% of its budget.
 */
export async function saveExpense(e: { id?: string; amount: string; place: string; date: string; categoryId: string | null }):
  Promise<{ ok: true; alert: { title: string; body: string } | null } | { error: string }> {
  const { supabase, household, userId } = await requireHousehold();
  const amount = parseAmount(e.amount);
  const place = e.place.trim().replace(/\s+/g, " ").slice(0, 60);
  if (amount === null) return { error: "Enter an amount, for example 35." };
  if (!place) return { error: "Say where or what it was for." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return { error: "Pick a date." };
  if (e.date > localDate(new Date().toISOString())) return { error: "The date can't be in the future." };
  const row = { amount, place, spent_on: e.date, category_id: e.categoryId };
  const { data, error } = e.id
    ? await supabase.from("expenses").update(row).eq("id", e.id).eq("household_id", household.id).select("id")
    : await supabase.from("expenses").insert({ ...row, household_id: household.id }).select("id");
  if (error) return { error: error.message };
  if (!data.length) return { error: "It was already deleted." };
  revalidatePath("/spending");
  return { ok: true, alert: await checkBudget(supabase, household.id, e.date, userId).catch(() => null) };
}

export async function deleteExpense(id: string): Promise<{ ok: true } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.from("expenses").delete().eq("id", id).eq("household_id", household.id);
  if (error) return { error: error.message };
  revalidatePath("/spending");
  return { ok: true };
}

/** After confirming a receipt: see checkBudget. Returns what to tell the person confirming. */
export async function checkReceiptBudget(receiptId: string): Promise<{ title: string; body: string } | null> {
  const { userId } = await requireHousehold();
  const { supabase, receipt } = await myReceipt(receiptId);
  if (receipt?.status !== "confirmed") return null;
  return checkBudget(supabase, receipt.household_id, receiptDate(receipt), userId);
}

// ---------- receipt photos (Cloudflare R2; older ones in Supabase Storage) ----------

/** The receipt, if this person can see it (row-level security decides). */
async function myReceipt(receiptId: string) {
  const { supabase } = await requireHousehold();
  const { data } = await supabase.from("receipts").select("*").eq("id", receiptId).maybeSingle<Receipt>();
  return { supabase, receipt: data };
}

/**
 * Links for the phone to upload a receipt's photo(s) straight to storage (valid 10 minutes).
 * Null when R2 isn't set up: the phone then uploads to Supabase Storage as before.
 */
export async function prepareReceiptUpload(receiptId: string, parts: number):
  Promise<{ path: string; url: string }[] | null | { error: string }> {
  const { receipt } = await myReceipt(receiptId);
  if (!receipt) return { error: "Receipt not found" };
  return uploadTargets(receipt.household_id, receipt.id, Math.min(Math.max(1, parts), 4));
}

/** The photo(s) are uploaded: save where they are, and delete any older ones no longer used. */
export async function attachReceiptPhotos(receiptId: string, paths: string[]): Promise<{ receipt: Receipt } | { error: string }> {
  const { supabase, receipt } = await myReceipt(receiptId);
  if (!receipt) return { error: "Receipt not found" };
  const mine = (p: string) => p.replace(/^r2:/, "").startsWith(`${receipt.household_id}/${receipt.id}`);
  if (!paths.length || paths.length > 4 || !paths.every(mine)) return { error: "Invalid photo" };
  const before = [receipt.storage_path, ...(receipt.extra_paths ?? [])].filter((p): p is string => !!p);
  const { data, error } = await supabase.from("receipts")
    .update({ storage_path: paths[0], extra_paths: paths.slice(1), status: "uploaded", error: null, ocr_queued_at: null })
    .eq("id", receipt.id).select("*").single<Receipt>();
  if (error) return { error: error.message };
  await deletePhotos(supabase, before.filter((p) => !paths.includes(p)));
  return { receipt: data };
}

/** Take one of a trip's receipts off it (added twice, or by mistake), with its prices and photos. */
export async function removeReceipt(receiptId: string): Promise<{ error?: string }> {
  const { supabase, receipt } = await myReceipt(receiptId);
  if (!receipt) return {}; // already gone
  const { error } = await supabase.rpc("remove_receipt", { p_receipt: receipt.id });
  if (error) return { error: error.message };
  const photos = [receipt.storage_path, ...(receipt.extra_paths ?? [])].filter((p): p is string => !!p);
  if (photos.length) await deletePhotos(supabase, photos);
  revalidatePath("/", "layout"); // Lists, Prices and Spending
  return {};
}

/** After confirming, when the household doesn't keep receipt photos. */
export async function removeReceiptPhotos(receiptId: string): Promise<void> {
  const { supabase, receipt } = await myReceipt(receiptId);
  if (!receipt?.storage_path) return;
  await deletePhotos(supabase, [receipt.storage_path, ...(receipt.extra_paths ?? [])]);
  await supabase.from("receipts").update({ storage_path: null, extra_paths: [] }).eq("id", receipt.id);
}

/**
 * "Scan a receipt" made a trip, but its photo never got uploaded (no signal, an error): remove
 * the empty trip again rather than leave it on the Lists page. Only an empty trip whose receipt
 * has no photo is removed.
 */
export async function discardEmptyTrip(listId: string): Promise<void> {
  const { supabase } = await requireHousehold();
  const [{ count: items }, { data: receipts }] = await Promise.all([
    supabase.from("list_items").select("*", { count: "exact", head: true }).eq("list_id", listId),
    supabase.from("receipts").select("id, storage_path").eq("list_id", listId),
  ]);
  if (items || (receipts ?? []).some((r) => r.storage_path)) return;
  if (receipts?.length) await supabase.from("receipts").delete().in("id", receipts.map((r) => r.id));
  await supabase.from("lists").delete().eq("id", listId);
  revalidatePath("/");
}

/** Lists page: the next batch of past trips while scrolling (see lib/lists.ts). */
export async function loadPastTrips(after: string, search = "") {
  const { supabase, household } = await requireHousehold();
  return pastTrips(supabase, household.id, after, search);
}

export async function deleteList(listId: string) {
  const { supabase } = await requireHousehold();
  // its receipts go with it (cascade), and with them their prices: delete their photos too
  const { data: receipts } = await supabase.from("receipts").select("storage_path, extra_paths").eq("list_id", listId);
  const { error } = await supabase.from("lists").delete().eq("id", listId);
  if (error) throw new Error(error.message);
  const photos = (receipts ?? []).flatMap((r) => [r.storage_path, ...(r.extra_paths ?? [])]).filter((p): p is string => !!p);
  if (photos.length) await deletePhotos(supabase, photos);
  revalidatePath("/", "layout"); // Lists, Prices and Spending
  redirect("/");
}

// ---------- settings ----------

/** Settings → Household: its name (not for a personal space) and whether receipt photos are kept. */
export async function updateHousehold(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, household, personal } = await requireHousehold();
  const name = String(form.get("household_name") ?? "").trim().slice(0, 80);
  const keep = form.get("keep_receipt_images") === "on";
  const { error } = await supabase
    .from("households")
    .update({ name: personal ? household.name : name || household.name, keep_receipt_images: keep })
    .eq("id", household.id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

/** Settings → Account: the name others in this household see (ticks, receipts). */
export async function updateDisplayName(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, household, userId } = await requireHousehold();
  const displayName = String(form.get("display_name") ?? "").trim().slice(0, 60);
  if (!displayName) return { error: "Enter your name" };
  const { error } = await supabase
    .from("household_members")
    .update({ display_name: displayName })
    .eq("household_id", household.id)
    .eq("user_id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

export async function regenerateInvite() {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.rpc("regenerate_invite_code", { p_household: household.id });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}
