import type { NextConfig } from "next";

// Every dashboard page shows live data for the signed-in manager, so pages render on each
// request. Cache Components is left off to keep data fetching simple to extend.
const nextConfig: NextConfig = {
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
