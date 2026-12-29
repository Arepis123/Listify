// Cloudflare Turnstile: checks that a person, not a bot, is signing in. Most people never see it;
// when Cloudflare isn't sure it shows a box to tick.
//
// Supabase is what enforces it (it refuses a sign-in without a valid token once CAPTCHA protection
// is on), because anyone can call Supabase without this page. So when no token can be had, the form
// still sends the request and lets Supabase decide: a wrong key here can't lock anyone out while
// it's off there, and turning it off there is enough if Cloudflare ever has a problem.

export interface TurnstileApi {
  render(box: HTMLElement, options: Record<string, unknown>): string | undefined;
  reset(id: string): void;
  remove(id: string): void;
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

// must come from this address: a copy stops working when Cloudflare updates it
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** a token works once, for 5 minutes; a phone that was asleep may still hold an old one */
const MAX_AGE = 4 * 60_000;
const MAX_WAIT = 15_000;
/** the normal widget is 300px wide, more than fits in the card on the narrowest phones */
const WIDGET_WIDTH = 300;

let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  return (loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = undefined; // no signal or an ad blocker: the next try loads it again
      script.remove();
      reject(new Error("Turnstile didn't load"));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  }));
}

export interface BotCheck {
  /** A token for one request, or undefined when there's none to be had. Waits while the check is
   *  running, and for as long as it takes when there's a box to tick. */
  token(): Promise<string | undefined>;
  /** Start over, after a token was used. */
  reset(): void;
  stop(): void;
}

export function startBotCheck({ box, sitekey, theme, onAsk, load = loadTurnstile }: {
  box: HTMLElement;
  sitekey: string;
  theme: "auto" | "light" | "dark";
  /** there's a box to tick (true), or no longer (false) */
  onAsk: (asking: boolean) => void;
  load?: () => Promise<TurnstileApi>;
}): BotCheck {
  let api: TurnstileApi | undefined;
  let id: string | undefined;
  let token: { value: string; at: number } | undefined;
  let waiting: ((value?: string) => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking = false;
  let failed = false;
  let stopped = false;

  function settle(value?: string) {
    clearTimeout(timer);
    const resolve = waiting;
    waiting = undefined;
    resolve?.(value);
  }

  function fail() {
    token = undefined;
    failed = true;
    settle();
  }

  async function start() {
    failed = false;
    try {
      api = await load();
      if (stopped) return;
      id = api.render(box, {
        sitekey,
        theme,
        size: box.clientWidth < WIDGET_WIDTH ? "compact" : "flexible",
        appearance: "interaction-only",
        "response-field": false,
        callback: (value: string) => {
          failed = false;
          if (waiting) settle(value);
          else token = { value, at: Date.now() };
        },
        "expired-callback": () => { token = undefined; },
        "error-callback": fail,
        "unsupported-callback": fail,
        "before-interactive-callback": () => {
          asking = true;
          clearTimeout(timer); // it's up to the person now
          onAsk(true);
        },
        "after-interactive-callback": () => { asking = false; },
      });
    } catch {
      if (!stopped) fail();
    }
  }

  function reset() {
    token = undefined;
    asking = false;
    onAsk(false);
    if (api && id) {
      failed = false;
      api.reset(id);
    } else if (failed) {
      void start();
    }
  }

  void start();

  return {
    token() {
      if (token && Date.now() - token.at < MAX_AGE) {
        const { value } = token;
        token = undefined;
        return Promise.resolve(value);
      }
      return new Promise((resolve) => {
        settle();
        waiting = resolve;
        if (!asking) timer = setTimeout(settle, MAX_WAIT);
        if (token || failed) reset();
      });
    },
    reset,
    stop() {
      stopped = true;
      settle();
      if (api && id) api.remove(id);
    },
  };
}
