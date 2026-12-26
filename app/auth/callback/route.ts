import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { EmailOtpType, User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { ensureProfileAndBootstrapAdmin } from "@/lib/auth";
import { NO_STORE_HEADERS } from "@/lib/http";
import {
  getPublicSupabaseAnonKey,
  getPublicSupabaseUrl,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import { sanitizeSafeRedirectPath } from "@/lib/url-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "magiclink",
  "invite",
]);

function decodeOptionalCookie(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function redirectWithCleanOAuthCookie(target: URL): NextResponse {
  const res = NextResponse.redirect(target);
  for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
    res.headers.set(key, value);
  }
  res.cookies.set("tw_oauth_next", "", {
    path: "/",
    maxAge: 0,
    sameSite: "lax",
  });
  return res;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);

  const rawNext =
    url.searchParams.get("next") ??
    decodeOptionalCookie(request.cookies.get("tw_oauth_next")?.value) ??
    "/";
  const nextPath = sanitizeSafeRedirectPath(rawNext, "/");

  const errParam = url.searchParams.get("error");
  if (errParam) {
    const mappedErr = errParam === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    return redirectWithCleanOAuthCookie(
      new URL(`/auth/login?error=${mappedErr}`, url.origin),
    );
  }

  if (!isSupabaseConfigured()) {
    return redirectWithCleanOAuthCookie(
      new URL("/auth/login?error=unconfigured", url.origin),
    );
  }

  const code = url.searchParams.get("code")?.trim() ?? "";
  const tokenHash = url.searchParams.get("token_hash")?.trim() ?? "";
  const rawType = url.searchParams.get("type")?.trim() ?? "";

  const hasValidCode = code.length > 0 && code.length <= 1024;
  const otpType = ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)
    ? (rawType as EmailOtpType)
    : null;
  const hasValidOtp = tokenHash.length > 0 && tokenHash.length <= 1024 && otpType !== null;

  if (!hasValidCode && !hasValidOtp) {
    return redirectWithCleanOAuthCookie(
      new URL("/auth/login?error=missing_code", url.origin),
    );
  }

  const redirectResponse = redirectWithCleanOAuthCookie(new URL(nextPath, url.origin));

  const supabase = createServerClient(
    getPublicSupabaseUrl(),
    getPublicSupabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options: CookieOptions;
          }>,
        ) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            redirectResponse.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  let authUser: User | null = null;

  if (hasValidCode) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectWithCleanOAuthCookie(
        new URL("/auth/login?error=auth_failed", url.origin),
      );
    }
    authUser = data.user;
  } else if (hasValidOtp && otpType) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error) {
      return redirectWithCleanOAuthCookie(
        new URL("/auth/login?error=auth_failed", url.origin),
      );
    }
    authUser = data.user;
  }

  // Trigger profile creation, OAuth metadata backfill, and verified-email admin bootstrap safely.
  if (authUser && isServiceRoleConfigured()) {
    try {
      await ensureProfileAndBootstrapAdmin(authUser);
    } catch (bootstrapError) {
      console.error(
        "[auth-callback] post-login bootstrap failed:",
        bootstrapError instanceof Error ? bootstrapError.message : "unknown",
      );
    }
  }

  return redirectResponse;
}
