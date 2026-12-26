import { authErrorToResponse, requireStaff, writeAuditLog } from "@/lib/auth";
import { jsonError, jsonOk, jsonRateLimited, parseUuidParam } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const staff = await requireStaff();

    const rl = checkRateLimit("admin-review-delete", staff.id, 40, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const reviewId = parseUuidParam(rawId);
    if (!reviewId) {
      return jsonError("รหัสรีวิวไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: review } = await admin
      .from("reviews")
      .select("id, post_id, user_id")
      .eq("id", reviewId)
      .maybeSingle();

    if (!review) {
      return jsonError("ไม่พบรีวิวที่ระบุ", 404, "NOT_FOUND");
    }

    const { error } = await admin.from("reviews").delete().eq("id", reviewId);
    if (error) {
      return jsonError("ไม่สามารถลบรีวิวได้", 500, "DB_ERROR");
    }

    await writeAuditLog(staff, "admin_delete_review", "review", reviewId, {
      post_id: review.post_id,
    });

    return jsonOk({ deleted: true, id: reviewId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error(
      "[api/admin/reviews/[id] DELETE] error:",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError("เกิดข้อผิดพลาดในการลบรีวิว", 500, "INTERNAL_ERROR");
  }
}
