import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const DEFAULT_API_BASE = "https://app.us-1.stg.kognitos.com";
const DEFAULT_ORGANIZATION_ID = "WSnn3S9kmdEGSEl2NRAzC";
const DEFAULT_WORKSPACE_ID = "zLUS9C5wvG6XZQLLrYMGO";
const DEFAULT_AUTOMATION_ID = "tr11jt5jBCZsvPlEvPs7D";

function env(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.length > 0 ? v : fallback;
}

export function getKognitosHttpConfig(): {
  base: string;
  org: string;
  workspace: string;
  automation: string;
  apiKey: string;
} {
  const apiKey = process.env.KOGNITOS_API_KEY ?? "";
  return {
    base: env("KOGNITOS_API_BASE_URL", DEFAULT_API_BASE).replace(/\/$/, ""),
    org: env("KOGNITOS_ORGANIZATION_ID", DEFAULT_ORGANIZATION_ID),
    workspace: env("KOGNITOS_WORKSPACE_ID", DEFAULT_WORKSPACE_ID),
    automation: env("KOGNITOS_AUTOMATION_ID", DEFAULT_AUTOMATION_ID),
    apiKey,
  };
}
