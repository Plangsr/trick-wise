"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getPublicSupabaseAnonKey,
  getPublicSupabaseUrl,
  isSupabaseConfigured,
} from "@/lib/supabase/env";

let cachedBrowserClient: SupabaseClient | null = null;

/**
 * Returns a browser Supabase client strictly for Auth flows (e.g. Google OAuth sign-in).
 * All table reads/writes MUST go through Next.js Server API routes (`/api/*`),
 * because RLS locks direct `anon` and `authenticated` table access.
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!cachedBrowserClient) {
    cachedBrowserClient = createBrowserClient(
      getPublicSupabaseUrl(),
      getPublicSupabaseAnonKey(),
    );
  }

  return cachedBrowserClient;
}
