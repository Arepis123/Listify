import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NewPasswordForm } from "./new-password-form";

export const metadata = { title: "Set a new password · Listify" };

/** Reached from the password-reset email (signed in by /auth/confirm) or Settings → Change password. */
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?reset_error=1");
  return <NewPasswordForm email={(data.claims.email as string | undefined) ?? ""} />;
}
