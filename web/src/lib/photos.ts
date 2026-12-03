import "server-only";
import { AwsClient } from "aws4fetch";
import type { SupabaseClient } from "@supabase/supabase-js";

// Receipt photos live in Cloudflare R2 (10 GB free, no download fees). Older photos may still be
// in Supabase Storage (1 GB free): a path saved as "r2:<key>" is in R2, a plain path in Supabase.
// Without R2 settings the app keeps using Supabase, as before. The R2 keys are server-only.

const R2_PREFIX = "r2:";
const BUCKET = "receipts"; // Supabase Storage bucket

function r2() {
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: id, R2_SECRET_ACCESS_KEY: secret, R2_BUCKET: bucket } = process.env;
  if (!account || !id || !secret || !bucket) return null;
  return {
    client: new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: "s3", region: "auto" }),
    base: `https://${account}.r2.cloudflarestorage.com/${bucket}`,
  };
}

export const usesR2 = () => r2() !== null;

/** Free storage, for the "~X MB of Y" line in Settings. */
export const freeStorageGb = () => (usesR2() ? 10 : 1);

const isR2 = (path: string) => path.startsWith(R2_PREFIX);
const keyOf = (path: string) => path.slice(R2_PREFIX.length);
const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/");

async function signR2(key: string, method: "GET" | "PUT", seconds: number): Promise<string> {
  const store = r2()!;
  const signed = await store.client.sign(`${store.base}/${encodeKey(key)}?X-Amz-Expires=${seconds}`,
    { method, aws: { signQuery: true } });
  return signed.url;
}

/**
 * Where the photo(s) for a receipt go, and links to upload them straight from the phone (valid
 * 10 minutes). Part 1 keeps the plain name; parts 2.. get -2, -3, … . Null without R2.
 */
export async function uploadTargets(householdId: string, receiptId: string, parts: number):
  Promise<{ path: string; url: string }[] | null> {
  if (!usesR2()) return null;
  return Promise.all(Array.from({ length: parts }, async (_, i) => {
    const key = `${householdId}/${receiptId}${i === 0 ? "" : `-${i + 1}`}.jpg`;
    return { path: R2_PREFIX + key, url: await signR2(key, "PUT", 600) };
  }));
}

/** Short-lived links to show or read the photos, in the same order (null where one is missing). */
export async function photoLinks(supabase: SupabaseClient, paths: string[], seconds: number): Promise<(string | null)[]> {
  const inSupabase = paths.filter((p) => !isR2(p));
  const signed = inSupabase.length
    ? (await supabase.storage.from(BUCKET).createSignedUrls(inSupabase, seconds)).data ?? []
    : [];
  const supa = new Map(inSupabase.map((p, i) => [p, signed[i]?.signedUrl ?? null]));
  return Promise.all(paths.map(async (p) => (isR2(p) ? (usesR2() ? signR2(keyOf(p), "GET", seconds) : null) : supa.get(p) ?? null)));
}

/** Delete these photos, wherever each one is. Never throws: a leftover photo isn't worth an error. */
export async function deletePhotos(supabase: SupabaseClient, paths: string[]): Promise<void> {
  try {
    const inSupabase = paths.filter((p) => !isR2(p));
    if (inSupabase.length) await supabase.storage.from(BUCKET).remove(inSupabase);
    const store = r2();
    if (store) {
      await Promise.all(paths.filter(isR2).map((p) =>
        store.client.fetch(`${store.base}/${encodeKey(keyOf(p))}`, { method: "DELETE" })));
    }
  } catch (e) {
    console.error("photos: could not delete", e);
  }
}

/** Delete every photo of a household (the last member leaving deletes the household). */
export async function deleteHouseholdPhotos(supabase: SupabaseClient, householdId: string): Promise<void> {
  try {
    const { data: files } = await supabase.storage.from(BUCKET).list(householdId, { limit: 1000 });
    if (files?.length) await supabase.storage.from(BUCKET).remove(files.map((f) => `${householdId}/${f.name}`));
    const store = r2();
    if (!store) return;
    for (let page = 0; page < 20; page++) {
      const res = await store.client.fetch(`${store.base}?list-type=2&max-keys=1000&prefix=${encodeURIComponent(`${householdId}/`)}`);
      const keys = [...(await res.text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
      if (!keys.length) break;
      await Promise.all(keys.map((k) => store.client.fetch(`${store.base}/${encodeKey(k)}`, { method: "DELETE" })));
    }
  } catch (e) {
    console.error("photos: could not delete household photos", e);
  }
}
