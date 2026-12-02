import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { BAR_COLORS, parseTheme, THEME_COOKIE } from "@/lib/theme";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorker } from "@/components/service-worker";
import "./globals.css";

const geist = Geist({ variable: "--font-sans", subsets: ["latin"] });

const { light: LIGHT_BAR, dark: DARK_BAR } = BAR_COLORS;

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
  // "system" follows the phone via prefers-color-scheme (see globals.css)
  return (
    <html lang="en" data-theme={pref} className={geist.variable}>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        {children}
        <Toaster theme={pref} position="top-center" />
        <ServiceWorker />
      </body>
    </html>
  );
}
