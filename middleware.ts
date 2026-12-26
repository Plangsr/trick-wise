import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getPublicSupabaseAnonKey,
  getPublicSupabaseUrl,
  isSupabaseConfigured,
} from "@/lib/supabase/env";

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname, searchParams } = request.nextUrl;

  // Rescue OAuth PKCE codes and email OTP confirmation links when Supabase
  // falls back to Site URL (e.g., `/?code=...` or `/?token_hash=...&type=signup`).
  if (pathname !== "/auth/callback" && !pathname.startsWith("/api/")) {
    const hasAuthCode = searchParams.has("code");
    const hasOtpToken = searchParams.has("token_hash") && searchParams.has("type");
    const hasAuthError =
      searchParams.has("error") && searchParams.has("error_description");

    if (hasAuthCode || hasOtpToken || hasAuthError) {
      const callbackUrl = new URL("/auth/callback", request.url);
      for (const key of [
        "code",
        "token_hash",
        "type",
        "next",
        "error",
        "error_description",
      ] as const) {
        const val = searchParams.get(key);
        if (val !== null) {
          callbackUrl.searchParams.set(key, val);
        }
      }
      return NextResponse.redirect(callbackUrl);
    }
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  if (!isSupabaseConfigured()) {
    return response;
  }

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
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Refresh the Supabase SSR session cookie safely without blocking public reads.
  await supabase.auth.getUser().catch(() => null);

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
