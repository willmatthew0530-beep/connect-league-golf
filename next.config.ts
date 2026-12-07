import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Player photos (up to 4 MB) are uploaded through a server action; the
  // default limit is 1 MB. Vercel caps request bodies at 4.5 MB regardless.
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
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
