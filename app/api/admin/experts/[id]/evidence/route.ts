import { authErrorToResponse, requireAdmin, writeAuditLog } from "@/lib/auth";
import { STORAGE_BUCKETS } from "@/lib/constants";
import { jsonError, jsonOk, jsonRateLimited, parseUuidParam } from "@/lib/http";
import { isOwnedStoragePath } from "@/lib/image-validation";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNED_URL_EXPIRES_SECONDS = 60;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: RouteContext) {
  try {
    // Strictly Admin ONLY — sub_admin is forbidden from viewing expert-evidence signed URLs
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-view-evidence", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const appId = parseUuidParam(rawId);
    if (!appId) {
      return jsonError("รหัสคำขอไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: app } = await admin
      .from("expert_applications")
      .select("id, user_id, evidence_paths")
      .eq("id", appId)
      .maybeSingle();

    if (!app) {
      return jsonError("ไม่พบคำขอรับรองผู้เชี่ยวชาญที่ระบุ", 404, "NOT_FOUND");
    }

    const rawPaths = Array.isArray(app.evidence_paths)
      ? (app.evidence_paths as string[])
      : [];

    const validPaths = rawPaths.filter((path) =>
      isOwnedStoragePath(path, app.user_id as string, ["png", "jpg", "webp", "pdf"]),
    );

    const files: Array<{ name: string; signedUrl: string; expiresIn: number }> = [];

    for (const path of validPaths) {
      const { data: signed, error: signErr } = await admin.storage
        .from(STORAGE_BUCKETS.EXPERT_EVIDENCE)
        .createSignedUrl(path, SIGNED_URL_EXPIRES_SECONDS);

      if (signErr || !signed?.signedUrl) {
        console.error(
          "[api/admin/experts/[id]/evidence] sign error:",
          signErr?.message ?? "missing url",
        );
        continue;
      }

      const safeUrl = sanitizeHttpUrl(signed.signedUrl);
      if (!safeUrl) continue;

      const fileName = path.split("/").pop() ?? "evidence";
      files.push({
        name: fileName,
        signedUrl: safeUrl,
        expiresIn: SIGNED_URL_EXPIRES_SECONDS,
      });
    }

    // Mandatory strict audit log whenever private evidence URLs are issued
    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "view_expert_evidence",
      "expert_application",
      appId,
      {
        applicant_id: app.user_id,
        file_count: files.length,
        expires_in_seconds: SIGNED_URL_EXPIRES_SECONDS,
      },
      { strict: true },
    );

    return jsonOk({
      application_id: appId,
      expires_in: SIGNED_URL_EXPIRES_SECONDS,
      files,
    });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error(
      "[api/admin/experts/[id]/evidence GET] error:",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError("ไม่สามารถสร้างลิงก์ชั่วคราวสำหรับไฟล์หลักฐานได้", 500, "INTERNAL_ERROR");
  }
}
