import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user (auth cookies + household data), so static shells
  // from Cache Components buy nothing here; keep plain dynamic rendering.
  cacheComponents: false,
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
