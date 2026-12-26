"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeHttpUrl } from "@/lib/url-safety";

let cachedBrowserClient: SupabaseClient | null = null;

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes("your-project-ref") ||
    lower.includes("your-supabase-anon-key")
  );
}

/**
 * Returns a browser Supabase client strictly for Auth flows (Email/Password & Google OAuth).
 * IMPORTANT: Next.js only inlines STATIC literal `process.env.NEXT_PUBLIC_*` reads into
 * client bundles — never replace these with dynamic `process.env[name]` lookups!
 * All table reads/writes MUST go through Next.js Server API routes (`/api/*`),
 * because RLS locks direct `anon` and `authenticated` table access.
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const rawAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!rawUrl || !rawAnonKey) {
    return null;
  }
  if (isPlaceholderValue(rawUrl) || isPlaceholderValue(rawAnonKey)) {
    return null;
  }
  if (sanitizeHttpUrl(rawUrl) === null) {
    return null;
  }

  if (!cachedBrowserClient) {
    cachedBrowserClient = createBrowserClient(rawUrl, rawAnonKey);
  }

  return cachedBrowserClient;
}
