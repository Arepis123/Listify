// Run: npx tsx src/lib/turnstile.test.ts
import assert from "node:assert/strict";
import { startBotCheck, type TurnstileApi } from "./turnstile";

type Options = Record<string, unknown> & { callback: (t: string) => void };

/** Stands in for Cloudflare's script */
function setup({ width = 320, load }: { width?: number; load?: () => Promise<TurnstileApi> } = {}) {
  const calls: string[] = [];
  const asks: boolean[] = [];
  let options = {} as Options;
  const api: TurnstileApi = {
    render: (_, o) => { options = o as Options; calls.push("render"); return "w1"; },
    reset: (id) => { calls.push(`reset ${id}`); },
    remove: (id) => { calls.push(`remove ${id}`); },
  };
  const check = startBotCheck({
    box: { clientWidth: width } as HTMLElement, sitekey: "key", theme: "auto",
    onAsk: (a) => asks.push(a), load: load ?? (async () => api),
  });
  const fire = (name: string, ...args: unknown[]) => (options[name] as (...a: unknown[]) => void)(...args);
  return { check, calls, asks, api, fire, get options() { return options; } };
}
const tick = () => new Promise((r) => setImmediate(r));
/** what the promise gave, or "waiting" */
const now = async (p: Promise<string | undefined>) => Promise.race([p, tick().then(tick).then(() => "waiting")]);

async function main() {
  const realNow = Date.now;
  const realSetTimeout = globalThis.setTimeout;

  // checked before the button is pressed: handed over at once, and only once
  let t = setup();
  await tick();
  assert.equal(t.options.size, "flexible");
  t.fire("callback", "A");
  assert.equal(await now(t.check.token()), "A");
  const second = t.check.token();
  assert.equal(await now(second), "waiting");
  t.fire("callback", "B");
  assert.equal(await second, "B");

  // pressed first: waits for the check
  t = setup({ width: 256 });
  const early = t.check.token();
  await tick();
  assert.equal(t.options.size, "compact"); // narrowest phones
  assert.equal(await now(early), "waiting");
  t.fire("callback", "C");
  assert.equal(await early, "C");

  // a phone that slept: the old token isn't used
  t = setup();
  await tick();
  t.fire("callback", "OLD");
  Date.now = () => realNow() + 10 * 60_000;
  const fresh = t.check.token();
  assert.deepEqual(t.calls, ["render", "reset w1"]);
  t.fire("callback", "NEW");
  assert.equal(await fresh, "NEW");
  Date.now = realNow;

  // expired: the same
  t = setup();
  await tick();
  t.fire("callback", "D");
  t.fire("expired-callback");
  assert.equal(await now(t.check.token()), "waiting");
  t.check.stop();

  // refused while waiting: goes on without (Supabase decides), and the next try starts over
  t = setup();
  await tick();
  const refused = t.check.token();
  t.fire("error-callback", "300010");
  assert.equal(await refused, undefined);
  const again = t.check.token();
  assert.deepEqual(t.calls, ["render", "reset w1"]);
  t.fire("callback", "E");
  assert.equal(await again, "E");

  // script blocked, then not: the next try loads it again
  let blocked = true;
  const inner = setup();
  t = setup({ load: async () => { if (blocked) throw new Error("blocked"); return inner.api; } });
  assert.equal(await t.check.token(), undefined);
  blocked = false;
  const later = t.check.token();
  await tick();
  inner.fire("callback", "F");
  assert.equal(await later, "F");

  // no answer at all: gives up after 15 seconds, unless there's a box to tick
  let pending: (() => void) | undefined;
  globalThis.setTimeout = ((fn: () => void, ms: number) => {
    assert.equal(ms, 15_000);
    pending = fn;
    return realSetTimeout(() => {}, 0);
  }) as unknown as typeof setTimeout;
  t = setup();
  await tick();
  const silent = t.check.token();
  pending!();
  assert.equal(await silent, undefined);
  pending = undefined;
  t.fire("before-interactive-callback");
  assert.deepEqual(t.asks, [true]);
  const ticking = t.check.token();
  assert.equal(pending, undefined);
  t.fire("after-interactive-callback");
  t.fire("callback", "G");
  assert.equal(await ticking, "G");
  t.check.reset();
  assert.deepEqual(t.asks, [true, false]);
  globalThis.setTimeout = realSetTimeout;

  // leaving the page
  t = setup();
  await tick();
  const left = t.check.token();
  t.check.stop();
  assert.equal(await left, undefined);
  assert.deepEqual(t.calls, ["render", "remove w1"]);
  t = setup();
  t.check.stop(); // before the script was there
  await tick();
  assert.deepEqual(t.calls, []);

  console.log("turnstile: ok");
}

void main();
