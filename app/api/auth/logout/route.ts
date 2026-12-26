import { jsonError, jsonOk } from "@/lib/http";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    if (!isSupabaseConfigured()) {
      return jsonOk({ loggedOut: true });
    }
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    return jsonOk({ loggedOut: true });
  } catch (error) {
    console.error("[api/auth/logout] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถออกจากระบบได้", 500, "INTERNAL_ERROR");
  }
}
