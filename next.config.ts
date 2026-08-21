import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Next's Server Action body limit (default 1 MB) is the binding constraint on
    // uploads, not the platform limit. Uploads are capped at 2 MB in
    // lib/validation.ts; 3 MB leaves headroom for multipart boundaries/headers.
    serverActions: { bodySizeLimit: "3mb" },
  },
  // Both are Node-native and must not be bundled into the Server Action graph.
  serverExternalPackages: ["happy-dom", "mammoth"],
};

export default nextConfig;
