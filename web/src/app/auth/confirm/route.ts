import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Where the sign-up confirmation email sends people back to. Supabase has already confirmed the
 * address by now; this signs the person in so they land in the app instead of the login page.
 * Handles both link styles Supabase can send: ?code=… (PKCE) and ?token_hash=…&type=….
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const supabase = await createClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  // the address the person actually used (the dev server may report its bind address, 0.0.0.0)
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const dest = new URL(`${proto}://${host}/`);
  // where to go after signing in: only paths inside this app (never another site)
  const next = url.searchParams.get("next");
  const safeNext = next && /^\/(?!\/)[\w\-/]*$/.test(next) ? next : "/";
  const isRecovery = type === "recovery" || safeNext === "/reset-password";
  if (ok) {
    dest.pathname = safeNext; // "/" goes on to household setup if this is a brand-new account
  } else if (isRecovery) {
    dest.pathname = "/login";
    dest.searchParams.set("reset_error", "1");
  } else {
    // e.g. the link was opened in a different browser than the one used to sign up: the email is
    // still confirmed, they just need to sign in
    dest.pathname = "/login";
    dest.searchParams.set(url.searchParams.get("error_description") ? "error" : "confirmed", "1");
  }
  return NextResponse.redirect(dest);
}
