import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PushMessage } from "@/lib/push-message";

export { listMessage, receiptMessage } from "@/lib/push-message";

function configured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  // Identifies the sender to Apple / Google push services: must be an https:// (or mailto:)
  // address. On Vercel that's the site itself; locally (http://), the project's public repo.
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.OCR_CALLBACK_ORIGIN?.startsWith("https://") ? process.env.OCR_CALLBACK_ORIGIN
    : "https://github.com/Arepis123/Listify";
  webpush.setVapidDetails(site, pub, priv);
  return true;
}

/**
 * Notify every device of every member of the household. Never throws: a notification that can't
 * be sent must not break saving the receipt. Devices the push service no longer knows (app
 * removed, permission turned off) are forgotten.
 */
export async function notifyHousehold(admin: SupabaseClient, householdId: string, msg: PushMessage,
  { kind, exceptUserId }: {
    /** only devices that chose this kind of notification */
    kind: "receipts" | "lists";
    /** whoever made the change: no point telling them */
    exceptUserId?: string | null;
  }): Promise<number> {
  try {
    if (!configured()) return 0;
    const { data: members } = await admin.from("household_members").select("user_id").eq("household_id", householdId);
    const userIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== exceptUserId);
    if (!userIds.length) return 0;
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth")
      .in("user_id", userIds).eq(kind === "receipts" ? "notify_receipts" : "notify_lists", true);

    const payload = JSON.stringify(msg);
    const results = await Promise.allSettled((subs ?? []).map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
        { TTL: 60 * 60 * 24, urgency: "high", topic: msg.tag.replace(/[^A-Za-z0-9]/g, "").slice(-32) /* ≤32 chars: the receipt / list id */, timeout: 10_000 })));

    const gone = results.flatMap((r, i) =>
      r.status === "rejected" && [404, 410].includes((r.reason as { statusCode?: number })?.statusCode ?? 0)
        ? [subs![i].endpoint] : []);
    if (gone.length) await admin.from("push_subscriptions").delete().in("endpoint", gone);
    return results.filter((r) => r.status === "fulfilled").length;
  } catch (e) {
    console.error("push: could not notify", e);
    return 0;
  }
}
