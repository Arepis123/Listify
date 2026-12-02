export type ThemePref = "system" | "light" | "dark";
export const THEME_COOKIE = "theme";
/** Browser/status bar colours, matching --background in globals.css */
export const BAR_COLORS = { light: "#ffffff", dark: "#0a0a0a" } as const;

export function parseTheme(v: string | undefined): ThemePref {
  return v === "light" || v === "dark" ? v : "system";
}
