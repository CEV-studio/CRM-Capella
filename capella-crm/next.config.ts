import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA,
  env: { NEXT_PUBLIC_ATLAS_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || "local" },
  // Le dossier parent contient d'autres projets (site vitrine, v3).
  // On indique explicitement la racine pour que Next.js ne s'y perde pas.
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
