import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return <LoginForm theme={theme} />;
}
