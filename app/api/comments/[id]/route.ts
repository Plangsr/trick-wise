import {
  authErrorToResponse,
  isUserSuspendedOrBanned,
  requireAuthUser,
  writeAuditLog,
} from "@/lib/auth";
import { jsonError, jsonOk, jsonRateLimited, parseUuidParam } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Allow suspended/banned users to erase their own comments (PDPA § 33),
    // while keeping staff moderation deletions blocked if staff is banned/suspended.
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("comment-delete", user.id, 20, 60_000 * 5);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const commentId = parseUuidParam(rawId);
    if (!commentId) {
      return jsonError("รหัสความคิดเห็นไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("comments")
      .select("id, user_id, post_id")
      .eq("id", commentId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบความคิดเห็นที่ต้องการลบ", 404, "NOT_FOUND");
    }

    const isOwner = existing.user_id === user.id;
    const isRestricted = isUserSuspendedOrBanned({
      is_banned: user.isBanned,
      suspended_until: user.suspendedUntil,
    });
    const isStaffRole = user.role === "admin" || user.role === "sub_admin";
    const isStaff = !isRestricted && isStaffRole;
    if (!isOwner && !isStaff) {
      if (isRestricted && isStaffRole) {
        return jsonError(
          user.isBanned
            ? "บัญชีของคุณถูกระงับการใช้งานถาวร"
            : "บัญชีของคุณถูกระงับสิทธิ์ชั่วคราว จึงไม่สามารถดำเนินการนี้ได้",
          403,
          user.isBanned ? "USER_BANNED" : "USER_SUSPENDED",
        );
      }
      return jsonError("คุณไม่มีสิทธิ์ลบความคิดเห็นนี้", 403, "FORBIDDEN");
    }

    const { error } = await admin.from("comments").delete().eq("id", commentId);
    if (error) {
      return jsonError("ไม่สามารถลบความคิดเห็นได้", 500, "DB_ERROR");
    }

    if (!isOwner && isStaff) {
      await writeAuditLog(
        { id: user.id, role: user.role },
        "delete_comment",
        "comment",
        commentId,
        { post_id: existing.post_id, previous_user_id: existing.user_id },
      );
    }

    return jsonOk({ deleted: true, id: commentId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/comments/[id] DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบความคิดเห็น", 500, "INTERNAL_ERROR");
  }
}
