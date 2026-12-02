"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TopographyBackground } from "@/components/backgrounds/topography";
import { ThemePicker } from "@/components/theme-picker";
import type { ThemePref } from "@/lib/theme";

export function LoginForm({ theme, notice }: { theme: ThemePref; notice?: "confirmed" | "error" }) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(
    notice === "confirmed" ? { kind: "info", text: "Your email is confirmed. Sign in to continue." }
    : notice === "error" ? { kind: "error", text: "That confirmation link has expired or was already used. Try signing in, or sign up again." }
    : null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } =
      mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            // the confirmation link brings people back to *this* app (not the project's default Site URL)
            options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
          });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: error.message });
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
          <CardTitle>{mode === "signin" ? "Sign in" : "Create an account"}</CardTitle>
          <CardDescription>
            {mode === "signin" ? "Welcome back." : "One account per person; share lists through your household."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {msg && (
              <Alert variant={msg.kind === "error" ? "destructive" : "default"}>
                <AlertDescription>{msg.text}</AlertDescription>
              </Alert>
            )}
            <Button className="w-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
            <Button type="button" variant="link" className="text-muted-foreground w-full font-normal"
              onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMsg(null); }}>
              {mode === "signin" ? "New here? Create an account" : "Have an account? Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
    </TopographyBackground>
  );
}
