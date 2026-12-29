import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user (auth cookies + household data), so static shells
  // from Cache Components buy nothing here; keep plain dynamic rendering.
  cacheComponents: false,
  // let an iPhone on the same Wi-Fi load the dev server (dev only)
  allowedDevOrigins: (process.env.DEV_LAN_HOSTS ?? "").split(",").filter(Boolean),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // no other site may show Listify inside its own page (to trick someone into tapping it);
          // X-Frame-Options says the same to older browsers
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // the service worker must never be cached, so phones pick up a new version right away
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
