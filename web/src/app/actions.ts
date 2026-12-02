"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireHousehold, setActiveHousehold } from "@/lib/household";
import { defaultListBase, uniqueListName } from "@/lib/list-name";
import { pastTrips } from "@/lib/lists";

export type FormState = { error?: string; ok?: string } | undefined;

// ---------- onboarding ----------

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

export async function joinHousehold(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data: hid, error } = await supabase.rpc("join_household", {
    p_code: String(form.get("code") ?? ""),
    p_display_name: String(form.get("display_name") ?? "").trim(),
  });
  if (error) return { error: error.message };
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
  if (error) return { error: error.message === "Invalid invite code" ? "That code doesn't match any household" : error.message };
  if (hid === household.id) return { error: `You're already in ${household.name}` };
  // already a member of that one too? joining is a no-op, so this just switches to it
  await setActiveHousehold(hid as string);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Settings → tap another household to show it on this device. */
export async function switchHousehold(householdId: string) {
  const { households } = await requireHousehold();
  if (!households.some((h) => h.id === householdId)) throw new Error("Not a member of that household");
  await setActiveHousehold(householdId);
  revalidatePath("/", "layout");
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
    const { data: files } = await supabase.storage.from("receipts").list(householdId, { limit: 1000 });
    if (files?.length) {
      await supabase.storage.from("receipts").remove(files.map((f) => `${householdId}/${f.name}`));
    }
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

export async function createList(form: FormData) {
  const { supabase, household } = await requireHousehold();
  let title = String(form.get("title") ?? "").trim();
  if (!title) {
    // "Groceries 3 Dec 26", or "… - 2" if this household already has a list by that name
    const base = defaultListBase();
    const { data: same } = await supabase.from("lists").select("title")
      .eq("household_id", household.id).ilike("title", `${base}%`);
    title = uniqueListName(base, (same ?? []).map((l) => l.title as string));
  }
  const { data, error } = await supabase
    .from("lists")
    .insert({ household_id: household.id, title })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  // optionally copy unpurchased items from another list
  const from = String(form.get("copy_from") ?? "");
  if (from) {
    const { data: prev } = await supabase
      .from("list_items")
      .select("name, quantity, unit, note, position")
      .eq("list_id", from)
      .eq("checked", false);
    if (prev?.length) {
      await supabase.from("list_items").insert(prev.map((p) => ({ ...p, list_id: data.id })));
    }
  }
  redirect(`/lists/${data.id}`);
}

/**
 * Start a new plan from a past trip: what was bought (same amounts, notes and categories),
 * unticked and in planning mode. A trip with nothing ticked copies every item instead.
 */
export async function duplicateList(listId: string): Promise<{ id: string } | { error: string }> {
  const { supabase, household } = await requireHousehold();
  const [{ data: list }, { data: items }] = await Promise.all([
    supabase.from("lists").select("title").eq("id", listId).eq("household_id", household.id).maybeSingle(),
    supabase.from("list_items").select("name, quantity, unit, note, category_id, checked")
      .eq("list_id", listId).order("position"),
  ]);
  if (!list) return { error: "List not found" };
  const bought = (items ?? []).filter((i) => i.checked);
  const copy = bought.length ? bought : (items ?? []);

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
  // no redirect() here: it's delivered as a thrown error, which the caller would take for a failure
  return { id: data.id };
}

/** Lists page: the next batch of past trips while scrolling (see lib/lists.ts). */
export async function loadPastTrips(after: string) {
  const { supabase, household } = await requireHousehold();
  return pastTrips(supabase, household.id, after);
}

export async function deleteList(listId: string) {
  const { supabase } = await requireHousehold();
  const { error } = await supabase.from("lists").delete().eq("id", listId);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  redirect("/");
}

// ---------- settings ----------

export async function updateSettings(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, household, userId } = await requireHousehold();
  const name = String(form.get("household_name") ?? "").trim();
  const displayName = String(form.get("display_name") ?? "").trim();
  const keep = form.get("keep_receipt_images") === "on";

  const { error: e1 } = await supabase
    .from("households")
    .update({ name: name || household.name, keep_receipt_images: keep })
    .eq("id", household.id);
  if (e1) return { error: e1.message };
  const { error: e2 } = await supabase
    .from("household_members")
    .update({ display_name: displayName })
    .eq("household_id", household.id)
    .eq("user_id", userId);
  if (e2) return { error: e2.message };
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

export async function regenerateInvite() {
  const { supabase, household } = await requireHousehold();
  const { error } = await supabase.rpc("regenerate_invite_code", { p_household: household.id });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}
