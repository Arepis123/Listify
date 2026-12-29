"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BotCheck, type BotCheckHandle } from "@/components/bot-check";
import { TopographyBackground } from "@/components/backgrounds/topography";
import { ThemePicker } from "@/components/theme-picker";
import { MIN_PASSWORD } from "@/lib/password";
import type { ThemePref } from "@/lib/theme";

type Mode = "signin" | "signup" | "reset";
export type LoginNotice = "confirmed" | "error" | "reset-error";

const errorText = (error: { code?: string; message: string }) =>
  error.code === "captcha_failed"
    ? "We couldn't check that you're not a bot. Try again in a moment. If it keeps happening, turn off any ad blocker or VPN for this page."
    : error.message;

export function LoginForm({ theme, notice }: { theme: ThemePref; notice?: LoginNotice }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(notice === "reset-error" ? "reset" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const botCheck = useRef<BotCheckHandle>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(
    notice === "confirmed" ? { kind: "info", text: "Your email is confirmed. Sign in to continue." }
    : notice === "error" ? { kind: "error", text: "That confirmation link has expired or was already used. Try signing in, or sign up again." }
    : notice === "reset-error" ? { kind: "error", text: "That reset link has expired or was already used, or was opened in a different browser. Request a new one below." }
    : null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const captchaToken = await botCheck.current?.token();
    if (mode === "reset") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        // the email link comes back here, signs in, then opens the "set a new password" page
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
        captchaToken,
      });
      setBusy(false);
      botCheck.current?.reset(); // a token works once
      if (error) return setMsg({ kind: "error", text: errorText(error) });
      // same message whether or not the address has an account (doesn't reveal who uses Listify)
      return setMsg({ kind: "info", text: `If ${email} has a Listify account, a reset link is on its way. Open it on this device, in this browser.` });
    }
    const { data, error } =
      mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
        : await supabase.auth.signUp({
            email,
            password,
            // the confirmation link brings people back to *this* app (not the project's default Site URL)
            options: { emailRedirectTo: `${window.location.origin}/auth/confirm`, captchaToken },
          });
    setBusy(false);
    if (error || !data.session) botCheck.current?.reset();
    if (error) return setMsg({ kind: "error", text: errorText(error) });
    if (mode === "signup" && !data.session) {
      return setMsg({ kind: "info", text: "Check your email to confirm your account, then sign in." });
    }
    router.replace("/");
    router.refresh();
  }

  return (
    // animated contour lines behind the form; line colour = this element's text colour
    <TopographyBackground className="min-h-dvh text-neutral-300 dark:text-neutral-700">
    {/* signed-out users can pick Light/Dark/System here too (saved per browser) */}
    <div className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-4 z-10">
      <ThemePicker initial={theme} compact />
    </div>
    <main className="text-foreground relative mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="mb-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="mx-auto mb-3 size-14" />
        <h1 className="text-2xl font-semibold tracking-tight">Listify</h1>
        <p className="text-muted-foreground bg-background/70 mx-auto w-fit rounded-md px-2 text-sm">Plan at home. Tick in the aisle. Scan the receipt.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{mode === "signin" ? "Sign in" : mode === "signup" ? "Create an account" : "Reset your password"}</CardTitle>
          <CardDescription>
            {mode === "signin" ? "Welcome back."
              : mode === "signup" ? "One account per person; share lists through your household."
              : "We'll email you a link to set a new password."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {mode !== "reset" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {mode === "signin" && (
                    <button type="button" disabled={busy} className="text-muted-foreground text-sm underline-offset-4 hover:underline"
                      onClick={() => { setMode("reset"); setMsg(null); }}>
                      Forgot password?
                    </button>
                  )}
                </div>
                {/* signing in takes any length: older accounts may have a shorter password */}
                <PasswordInput id="password" required minLength={mode === "signup" ? MIN_PASSWORD : undefined}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password} onChange={(e) => setPassword(e.target.value)} />
                {mode === "signup" && <p className="text-muted-foreground text-xs">At least {MIN_PASSWORD} characters</p>}
              </div>
            )}
            {msg && (
              <Alert variant={msg.kind === "error" ? "destructive" : "default"}>
                <AlertDescription>{msg.text}</AlertDescription>
              </Alert>
            )}
            <div>
              <BotCheck ref={botCheck} theme={theme} />
              <Button className="w-full" disabled={busy}>
                {busy && <Loader2 className="animate-spin" />}
                {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
              </Button>
            </div>
            <Button type="button" variant="link" disabled={busy} className="text-muted-foreground w-full font-normal"
              onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMsg(null); }}>
              {mode === "signin" ? "New here? Create an account" : mode === "signup" ? "Have an account? Sign in" : "Back to sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
    </TopographyBackground>
  );
}
