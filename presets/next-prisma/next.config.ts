import type { NextConfig } from "next";
import { staticSecurityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Standalone output lets the Dockerfile ship only the traced server files.
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    // Room for a 2 MiB avatar (the limit enforced in src/server/uploads.ts) plus multipart overhead.
    serverActions: { bodySizeLimit: "3mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: [...staticSecurityHeaders] }];
  },
};

export default nextConfig;
