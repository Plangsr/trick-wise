import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import {
  getPublicSupabaseAnonKey,
  getPublicSupabaseUrl,
  getServiceRoleKey,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";

/**
 * Creates a cookie-aware Supabase server client bound to the incoming request session.
 * Used exclusively for reading/verifying Supabase Auth sessions (`auth.getUser()`),
 * exchanging OAuth codes, and signing out.
 */
export async function createServerSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(getPublicSupabaseUrl(), getPublicSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>,
      ) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where mutating cookies is disallowed.
          // Route handlers and middleware handle session cookie refreshes.
        }
      },
    },
  });
}

/**
 * Creates a privileged server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * MUST ONLY be called from Next.js server contexts / API route handlers after
 * explicit authentication, authorization, and Zod input validation.
 */
export function createAdminSupabaseClient(): SupabaseClient {
  if (!isServiceRoleConfigured()) {
    throw new Error(
      "Supabase service role is not configured. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return createClient(getPublicSupabaseUrl(), getServiceRoleKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
