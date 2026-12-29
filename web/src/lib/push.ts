import "server-only";
import { createHash } from "node:crypto";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type PushMessage, updateMessage } from "@/lib/push-message";
import { type Update, hasSeen } from "@/lib/whats-new";

export {
  budgetMessage, exportMessage, listMessage, monthSummaryMessage, receiptMessage, shopMessage,
} from "@/lib/push-message";

/** the push_subscriptions column that says whether a device wants this kind */
const KIND_COLUMN = {
  receipts: "notify_receipts", lists: "notify_lists", reminders: "notify_reminders", budget: "notify_budget",
} as const;

const DAY = 60 * 60 * 24;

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
  { kind, exceptUserId, ttl }: {
    /** only devices that chose this kind of notification */
    kind: keyof typeof KIND_COLUMN;
    /** whoever made the change: no point telling them */
    exceptUserId?: string | null;
    /** seconds a phone that's off can still get it; a day unless given */
    ttl?: number;
  }): Promise<number> {
  try {
    if (!configured()) return 0;
    const { data: members } = await admin.from("household_members").select("user_id").eq("household_id", householdId);
    const userIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== exceptUserId);
    if (!userIds.length) return 0;
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth")
      .in("user_id", userIds).eq(KIND_COLUMN[kind], true);
    return await send(admin, subs ?? [], msg, ttl);
  } catch (e) {
    console.error("push: could not notify", e);
    return 0;
  }
}

/**
 * Notify every device of one person about something they asked for (so whichever kinds they chose:
 * a device with all of them off isn't subscribed). Never throws.
 */
export async function notifyUser(admin: SupabaseClient, userId: string, msg: PushMessage): Promise<number> {
  try {
    if (!configured()) return 0;
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
    return await send(admin, subs ?? [], msg);
  } catch (e) {
    console.error("push: could not notify", e);
    return 0;
  }
}

/**
 * Tell every device about an update of the app, once: safe to call as often as you like. People
 * who opened or closed "What's new" already aren't told again. Never throws.
 */
export async function announceUpdate(admin: SupabaseClient, update: Update): Promise<number> {
  try {
    if (!configured()) return 0;
    // marked as sent first, in one step: better to miss a device than to tell it twice
    const { data: subs, error } = await admin.from("push_subscriptions").update({ update_sent: update.date })
      .eq("notify_updates", true).or(`update_sent.is.null,update_sent.lt.${update.date}`)
      .select("endpoint, p256dh, auth, user_id");
    if (error) throw new Error(error.message);
    const seen = new Map(await Promise.all([...new Set((subs ?? []).map((s) => s.user_id as string))].map(async (id) => {
      const { data } = await admin.auth.admin.getUserById(id);
      return [id, hasSeen(data.user?.user_metadata, [update])] as const;
    })));
    return await send(admin, (subs ?? []).filter((s) => !seen.get(s.user_id)), updateMessage(update));
  } catch (e) {
    console.error("push: could not announce the update", e);
    return 0;
  }
}

/** Send to these devices; ones the push service no longer knows are forgotten. Returns how many got it. */
async function send(admin: SupabaseClient, subs: { endpoint: string; p256dh: string; auth: string }[], msg: PushMessage, ttl = DAY): Promise<number> {
  const payload = JSON.stringify(msg);
  // a message still waiting for a phone that's off is replaced by a newer one with the same topic:
  // the tag, made to fit (32 characters at most, letters and digits)
  const topic = createHash("sha256").update(msg.tag).digest("base64url").slice(0, 32);
  const results = await Promise.allSettled(subs.map((s) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
      { TTL: ttl, urgency: "high", topic, timeout: 10_000 })));

  const gone = results.flatMap((r, i) =>
    r.status === "rejected" && [404, 410].includes((r.reason as { statusCode?: number })?.statusCode ?? 0)
      ? [subs[i].endpoint] : []);
  if (gone.length) await admin.from("push_subscriptions").delete().in("endpoint", gone);
  return results.filter((r) => r.status === "fulfilled").length;
}
