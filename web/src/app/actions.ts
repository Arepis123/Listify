"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireHousehold } from "@/lib/household";

export type FormState = { error?: string; ok?: string } | undefined;

// ---------- onboarding ----------

export async function createHousehold(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_household", {
    p_name: String(form.get("name") ?? "").trim() || "Home",
    p_display_name: String(form.get("display_name") ?? "").trim(),
  });
  if (error) return { error: error.message };
  redirect("/");
}

export async function joinHousehold(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_household", {
    p_code: String(form.get("code") ?? ""),
    p_display_name: String(form.get("display_name") ?? "").trim(),
  });
  if (error) return { error: error.message };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// ---------- lists ----------

export async function createList(form: FormData) {
  const { supabase, household } = await requireHousehold();
  const title =
    String(form.get("title") ?? "").trim() ||
    `Groceries ${new Date().toLocaleDateString("en-MY", { day: "numeric", month: "short" })}`;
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
