import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import { STORAGE_BUCKETS } from "@/lib/constants";
import { jsonError, jsonOk, jsonRateLimited, parseUuidParam } from "@/lib/http";
import { isOwnedStoragePath } from "@/lib/image-validation";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Allow suspended/banned users to delete their own applications & evidence (PDPA § 33)
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("expert-app-delete", user.id, 10, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const appId = parseUuidParam(rawId);
    if (!appId) {
      return jsonError("รหัสคำขอไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: app, error: lookupErr } = await admin
      .from("expert_applications")
      .select("id, user_id, evidence_paths")
      .eq("id", appId)
      .maybeSingle();

    if (lookupErr) {
      return jsonError("ไม่สามารถตรวจสอบคำขอรับรองได้", 500, "DB_ERROR");
    }

    if (!app) {
      return jsonError("ไม่พบคำขอรับรองที่ต้องการลบ", 404, "NOT_FOUND");
    }

    // Owner-only PDPA deletion
    if (app.user_id !== user.id) {
      return jsonError("คุณไม่มีสิทธิ์ลบคำขอของผู้ใช้อื่น", 403, "FORBIDDEN");
    }

    // Remove private evidence files not referenced by any other application of this user BEFORE deleting the row
    const candidatePaths = Array.from(
      new Set(
        ((app.evidence_paths ?? []) as string[]).filter((path) =>
          isOwnedStoragePath(path, user.id, ["png", "jpg", "webp", "pdf"]),
        ),
      ),
    );

    if (candidatePaths.length > 0) {
      const { data: remainingApps, error: remainingErr } = await admin
        .from("expert_applications")
        .select("evidence_paths")
        .eq("user_id", user.id)
        .neq("id", appId);

      if (remainingErr) {
        console.error(
          "[api/experts/applications/[id] DELETE] remaining apps lookup error:",
          remainingErr.message,
        );
        return jsonError(
          "ไม่สามารถตรวจสอบไฟล์หลักฐานที่เชื่อมโยงกับคำขออื่นได้",
          500,
          "EVIDENCE_LOOKUP_FAILED",
        );
      }

      const stillReferenced = new Set<string>();
      for (const row of (remainingApps ?? []) as Array<{ evidence_paths: string[] | null }>) {
        for (const path of row.evidence_paths ?? []) {
          stillReferenced.add(path);
        }
      }

      const toRemove = candidatePaths.filter((path) => !stillReferenced.has(path));
      for (let i = 0; i < toRemove.length; i += 100) {
        const batch = toRemove.slice(i, i + 100);
        const { error: storageErr } = await admin.storage
          .from(STORAGE_BUCKETS.EXPERT_EVIDENCE)
          .remove(batch);
        if (storageErr) {
          console.error(
            "[api/experts/applications/[id] DELETE] evidence cleanup error:",
            storageErr.message,
          );
          return jsonError(
            "ไม่สามารถลบไฟล์หลักฐานส่วนตัวได้ จึงยังไม่ลบคำขอ",
            500,
            "EVIDENCE_CLEANUP_FAILED",
          );
        }
      }
    }

    const { error: deleteErr } = await admin
      .from("expert_applications")
      .delete()
      .eq("id", appId)
      .eq("user_id", user.id);

    if (deleteErr) {
      return jsonError("ไม่สามารถลบคำขอได้", 500, "DB_ERROR");
    }

    return jsonOk({ deleted: true, id: appId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error(
      "[api/experts/applications/[id] DELETE] error:",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError("เกิดข้อผิดพลาดในการลบคำขอรับรอง", 500, "INTERNAL_ERROR");
  }
}
