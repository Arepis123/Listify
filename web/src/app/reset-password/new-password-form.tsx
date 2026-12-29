"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD } from "@/lib/password";
import { cn } from "@/lib/utils";

export function NewPasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      return setError(error.message.includes("different from the old")
        ? "That's your current password — choose a new one."
        : error.message);
    }
    toast.success("Password updated");
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground mb-2 -ml-2 self-start")}>
        <ChevronLeft /> Back to Listify
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Set a new password</CardTitle>
          {email && <CardDescription>For {email}</CardDescription>}
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {/* lets password managers save the new password against the right account */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <PasswordInput id="new-password" required minLength={MIN_PASSWORD} autoComplete="new-password"
                value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
              <p className="text-muted-foreground text-xs">At least {MIN_PASSWORD} characters</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password-again">Type it again</Label>
              <PasswordInput id="new-password-again" required minLength={MIN_PASSWORD} autoComplete="new-password"
                value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            {error && (
              <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
            )}
            <Button className="w-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Save new password
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
