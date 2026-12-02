import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { LoginForm } from "./login-form";

export default async function LoginPage(props: PageProps<"/login">) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const q = await props.searchParams;
  const notice = q.confirmed ? "confirmed" : q.error ? "error" : undefined;
  return <LoginForm theme={theme} notice={notice} />;
}
