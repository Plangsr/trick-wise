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
    // Allow suspended/banned users to erase their own expert notes (PDPA § 33),
    // while keeping staff moderation deletions blocked if staff is banned/suspended.
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("expert-note-delete", user.id, 20, 60_000 * 5);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const noteId = parseUuidParam(rawId);
    if (!noteId) {
      return jsonError("รหัสหมายเหตุผู้เชี่ยวชาญไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: note } = await admin
      .from("expert_notes")
      .select("id, post_id, expert_id")
      .eq("id", noteId)
      .maybeSingle();

    if (!note) {
      return jsonError("ไม่พบหมายเหตุผู้เชี่ยวชาญที่ต้องการลบ", 404, "NOT_FOUND");
    }

    const isOwner = note.expert_id === user.id;
    const isRestricted = isUserSuspendedOrBanned({
      is_banned: user.isBanned,
      suspended_until: user.suspendedUntil,
    });
    const isStaffRole = user.role === "admin" || user.role === "sub_admin";
    const isStaff = isStaffRole && !isRestricted;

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
      return jsonError("คุณไม่มีสิทธิ์ลบหมายเหตุผู้เชี่ยวชาญนี้", 403, "FORBIDDEN");
    }

    const { error } = await admin.from("expert_notes").delete().eq("id", noteId);
    if (error) {
      return jsonError("ไม่สามารถลบหมายเหตุผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    if (!isOwner && isStaff) {
      await writeAuditLog(user, "delete_expert_note", "expert_note", noteId, {
        post_id: note.post_id,
      });
    }

    return jsonOk({ deleted: true, id: noteId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error(
      "[api/expert-notes/[id] DELETE] error:",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError("เกิดข้อผิดพลาดในการลบหมายเหตุผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}
