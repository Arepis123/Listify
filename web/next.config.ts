import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user (auth cookies + household data), so static shells
  // from Cache Components buy nothing here; keep plain dynamic rendering.
  cacheComponents: false,
  // let an iPhone on the same Wi-Fi load the dev server (dev only)
  allowedDevOrigins: (process.env.DEV_LAN_HOSTS ?? "").split(",").filter(Boolean),
  async headers() {
    // the service worker must never be cached, so phones pick up a new version right away
    return [{
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      ],
    }];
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
