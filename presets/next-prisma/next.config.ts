import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output lets the Dockerfile ship only the traced server files.
  output: "standalone",
  poweredByHeader: false,
};

export default nextConfig;
