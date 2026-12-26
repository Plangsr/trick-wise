import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { NO_STORE_HEADERS } from "@/lib/http";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeSafeRedirectPath } from "@/lib/url-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectWithNoStore(target: URL): NextResponse {
  const res = NextResponse.redirect(target);
  for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
    res.headers.set(key, value);
  }
  return res;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = sanitizeSafeRedirectPath(url.searchParams.get("next"), "/");

  if (!isSupabaseConfigured()) {
    return redirectWithNoStore(new URL("/auth/login?error=unconfigured", url.origin));
  }

  if (!code || code.length > 512) {
    return redirectWithNoStore(new URL("/auth/login?error=missing_code", url.origin));
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return redirectWithNoStore(new URL("/auth/login?error=unconfigured", url.origin));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return redirectWithNoStore(new URL("/auth/login?error=auth_failed", url.origin));
  }

  // Trigger profile creation + idempotent verified-email admin bootstrap safely.
  try {
    await getAuthenticatedUser();
  } catch (bootstrapError) {
    console.error(
      "[auth-callback] post-login bootstrap failed:",
      bootstrapError instanceof Error ? bootstrapError.message : "unknown",
    );
  }

  return redirectWithNoStore(new URL(nextPath, url.origin));
}
