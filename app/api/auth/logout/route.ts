import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/http";
import {
  getPublicSupabaseAnonKey,
  getPublicSupabaseUrl,
  isSupabaseConfigured,
} from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const incomingCookies = req.cookies.getAll();
    const response = jsonOk({ loggedOut: true });

    if (isSupabaseConfigured()) {
      const supabase = createServerClient(
        getPublicSupabaseUrl(),
        getPublicSupabaseAnonKey(),
        {
          cookies: {
            getAll() {
              return req.cookies.getAll();
            },
            setAll(
              cookiesToSet: Array<{
                name: string;
                value: string;
                options: CookieOptions;
              }>,
            ) {
              for (const { name, value, options } of cookiesToSet) {
                req.cookies.set(name, value);
                response.cookies.set(name, value, options);
              }
            },
          },
        },
      );

      await supabase.auth.signOut().catch(() => null);
    }

    // Explicitly expire any leftover sb-* session cookies (plus tw_oauth_next)
    // so corrupted or expired sessions always clear 100%.
    for (const cookie of incomingCookies) {
      if (cookie.name.startsWith("sb-") || cookie.name === "tw_oauth_next") {
        response.cookies.set(cookie.name, "", {
          path: "/",
          maxAge: 0,
          sameSite: "lax",
        });
      }
    }

    return response;
  } catch (error) {
    console.error(
      "[api/auth/logout] error:",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError("ไม่สามารถออกจากระบบได้", 500, "INTERNAL_ERROR");
  }
}
