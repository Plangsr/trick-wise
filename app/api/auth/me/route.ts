import { authErrorToResponse, getAuthenticatedUser } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/http";
import { isServiceRoleConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const configured = isServiceRoleConfigured();
    if (!configured) {
      return jsonOk({ user: null, configured: false });
    }
    const user = await getAuthenticatedUser();
    return jsonOk({ user, configured: true });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/auth/me] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้", 500, "INTERNAL_ERROR");
  }
}
