import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user (auth cookies + household data), so static shells
  // from Cache Components buy nothing here; keep plain dynamic rendering.
  cacheComponents: false,
  // let an iPhone on the same Wi-Fi load the dev server (dev only)
  allowedDevOrigins: (process.env.DEV_LAN_HOSTS ?? "").split(",").filter(Boolean),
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
