// Browser side of "receipt ready" notifications: ask permission, subscribe this device with the
// push service, and save it (push_subscriptions) so /api/ocr/result can notify it.
import { createClient } from "@/lib/supabase/client";

/** Only production builds register the service worker (see components/service-worker.tsx). */
const SW_ENABLED = process.env.NODE_ENV === "production";

export type PushState =
  | "unsupported" // this browser can't do web notifications (or a dev build)
  | "needs-install" // iPhone/iPad in a Safari tab: only the Home Screen app can be notified
  | "denied" // permission was refused; only the phone's settings can undo that
  | "off"
  | "on";

function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function supported(): boolean {
  return SW_ENABLED && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window &&
    !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !isStandalone()) return "needs-install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  return (await currentSubscription()) ? "on" : "off";
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function save(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const { error } = await createClient().rpc("save_push_subscription", {
    p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh ?? "", p_auth: json.keys?.auth ?? "",
  });
  if (error) throw new Error(error.message);
}

/**
 * Turn notifications on for this device. Call straight from a tap: iPhones only show the
 * permission prompt in response to one. Returns the resulting state.
 */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return pushState();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
    }));
  await save(sub);
  return "on";
}

/** Turn notifications off for this device (also used on sign-out). Never throws. */
export async function disablePush(): Promise<void> {
  try {
    if (!supported()) return;
    const sub = await currentSubscription();
    if (!sub) return;
    await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  } catch {
    /* ignore: worst case the device gets one more notification and is then forgotten */
  }
}

/**
 * On app start: make sure a device that has notifications on is saved for whoever is signed in
 * now (e.g. after the database was reset, or the push service renewed the address).
 */
export async function resyncPush(): Promise<void> {
  try {
    if (!supported() || Notification.permission !== "granted") return;
    const sub = await currentSubscription();
    if (sub) await save(sub);
  } catch {
    /* ignore */
  }
}

/** Which kinds of notification this device gets. */
export interface PushPrefs {
  /** a receipt is ready to review, or couldn't be read */
  receipts: boolean;
  /** someone in the household created a list or changed its items */
  lists: boolean;
  /** the morning of a list's shopping day */
  reminders: boolean;
  /** the month's budget is nearly used, or used up; and what the month came to */
  budget: boolean;
  /** the app itself has something new */
  updates: boolean;
}

/** This device's choices, or null when it has no notifications on at all. */
export async function getPrefs(): Promise<PushPrefs | null> {
  try {
    if (!supported() || Notification.permission !== "granted") return null;
    const sub = await currentSubscription();
    if (!sub) return null;
    const { data } = await createClient().from("push_subscriptions")
      .select("notify_receipts, notify_lists, notify_reminders, notify_budget, notify_updates").eq("endpoint", sub.endpoint).maybeSingle();
    return data ? {
      receipts: data.notify_receipts as boolean, lists: data.notify_lists as boolean,
      reminders: data.notify_reminders as boolean, budget: data.notify_budget as boolean, updates: data.notify_updates as boolean,
    } : null;
  } catch {
    return null;
  }
}

/**
 * Save this device's choices. Turning the first kind on asks for permission and subscribes
 * (call straight from a tap); turning all off unsubscribes the device. Returns the new state.
 */
export async function setPrefs(prefs: PushPrefs): Promise<PushState> {
  if (!Object.values(prefs).some(Boolean)) {
    await disablePush();
    return "off";
  }
  if (!(await currentSubscription()) || Notification.permission !== "granted") {
    const state = await enablePush();
    if (state !== "on") return state;
  }
  const sub = await currentSubscription();
  if (!sub) return pushState();
  const { error } = await createClient().from("push_subscriptions")
    .update({
      notify_receipts: prefs.receipts, notify_lists: prefs.lists, notify_reminders: prefs.reminders, notify_budget: prefs.budget,
      notify_updates: prefs.updates,
    }).eq("endpoint", sub.endpoint);
  if (error) throw new Error(error.message);
  return "on";
}
