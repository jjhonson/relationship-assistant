import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Codespaces forwards browser requests through a per-Codespace hostname.
 * Restrict the Server Actions origin allowlist to this exact development
 * Codespace, never all *.app.github.dev hosts (other developers own those).
 */
export function codespaceServerActionOrigins(env: {
  NODE_ENV?: string;
  CODESPACE_NAME?: string;
}): string[] {
  const name = env.CODESPACE_NAME;
  if (env.NODE_ENV !== "development" || !name ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return [];
  return [`${name}-3000.app.github.dev`, "localhost:3000"];
}

const codespaceOrigins = codespaceServerActionOrigins(process.env);
const nextConfig: NextConfig = {
  // Store, credentials and recovery files are operator inputs at runtime.
  // Keep every route's packaged server dependencies independent of them.
  outputFileTracingExcludes: {
    "/*": ["./.data/**/*", "./.env*", "./credentials/**/*", "./backups/**/*", "./*.raenc", "./*.pem", "./*.key"],
  },
  async headers() {
    return [{source:"/home/granola",headers:[
      {key:"Cache-Control",value:"private, no-store, max-age=0"},
      {key:"Referrer-Policy",value:"no-referrer"},
    ]}];
  },
  ...(process.env.RA_RELEASE_PREVIEW === "fictional" ? { devIndicators: false as const } : {}),
  // Development action traces can include form arguments and private notes.
  logging: { serverFunctions: false },
  experimental: {
    // Still bounded by MAX_CAPTURE_IMAGE_BYTES in server-side validation.
    serverActions: {
      bodySizeLimit: "5mb",
      ...(codespaceOrigins.length ? { allowedOrigins: codespaceOrigins } : {}),
    },
  },
};

export default function config(phase: string, { defaultConfig }: { defaultConfig: NextConfig }) {
  // Next's standalone copier handles these names outside output file tracing.
  // Refuse the build before it can copy either file into a distribution.
  if (phase === PHASE_PRODUCTION_BUILD && (nextConfig.output ?? defaultConfig.output) === "standalone" &&
      [".env", ".env.production"].some(name => existsSync(join(__dirname, name)))) {
    throw new Error("Standalone packaging requires a clean source archive without dotenv runtime inputs.");
  }
  return nextConfig;
}
