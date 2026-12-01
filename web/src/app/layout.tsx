import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE, THEMES } from "@/lib/theme";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

const LIGHT_BAR = "#ffffff";
const DARK_BAR = "#1a201b";

export const metadata: Metadata = {
  title: "Listify",
  description: "Shared grocery lists with receipt scanning",
  // "Add to Home Screen" on iPhone opens full-screen like a native app
  appleWebApp: { capable: true, title: "Listify", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export async function generateViewport(): Promise<Viewport> {
  const pref = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover", // draw under the notch; safe-area padding keeps content clear
    themeColor:
      pref === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: LIGHT_BAR },
            { media: "(prefers-color-scheme: dark)", color: DARK_BAR },
          ]
        : pref === "dark" ? DARK_BAR : LIGHT_BAR,
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const pref = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  // no data-theme = follow the phone's light/dark setting (daisyUI prefersdark)
  const dataTheme = pref === "system" ? undefined : THEMES[pref];
  return (
    <html lang="en" data-theme={dataTheme}>
      <body className={`${geist.variable} min-h-dvh bg-base-200 text-base-content antialiased`}>{children}</body>
    </html>
  );
}
