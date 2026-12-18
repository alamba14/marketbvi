import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Tutorial videos (~6 MB) and icons: phones keep them a day instead of re-checking on every view (18/12 speed audit).
  // Not hashed names, so a replaced file shows within a day (a week at most while the old one revalidates).
  async headers() {
    return [
      { source: "/videos/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/icons/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
