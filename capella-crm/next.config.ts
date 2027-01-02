import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers(){
    return [
     // Only public, versioned stylesheets. Never cache CRM pages or API responses here.
     ...['original','adjust'].map(name=>({
       source:'/atlas/'+name+'.css',
       has:[{type:'query' as const,key:'v'}],
       headers:[{key:'Cache-Control',value:'public, max-age=86400'}],
     })),
     {source:'/atlas-sw.js',headers:[{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},{key:'X-Content-Type-Options',value:'nosniff'}]},
     {source:'/:path*',headers:[{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},{key:'X-Content-Type-Options',value:'nosniff'}]}
    ];
  },
  outputFileTracingExcludes: { "/*": ["./.harvey/**/*", "./corpus/**/*"] },
  serverExternalPackages: ['exceljs','imapflow','mailparser','nodemailer'],
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA,
  env: { NEXT_PUBLIC_ATLAS_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || "local" },
  // Le dossier parent contient d'autres projets (site vitrine, v3).
  // On indique explicitement la racine pour que Next.js ne s'y perde pas.
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
