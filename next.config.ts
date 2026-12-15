import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Labs used to have one route per console. They all run in /console now.
  async redirects() {
    return [
      {
        source: "/labs/:lab/:provider(aws|azure)",
        destination: "/console/:provider?lab=:lab",
        permanent: false,
      },
    ];
  },
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
