import { z } from "zod";
import { authErrorToResponse, requireStaff, writeAuditLog } from "@/lib/auth";
import {
  formatZodError,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  parseUuidParam,
  readBoundedJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const updateCommentStatusSchema = z.object({
  status: z.enum(["published", "hidden", "removed"]),
});

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const actor = await requireStaff();

    const rl = checkRateLimit("admin-comment-action", actor.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const commentId = parseUuidParam(rawId);
    if (!commentId) {
      return jsonError("รหัสความคิดเห็นไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const body = await readBoundedJson(req, 4096);
    const parsed = updateCommentStatusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("comments")
      .select("id, post_id, status")
      .eq("id", commentId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบความคิดเห็นที่ระบุ", 404, "NOT_FOUND");
    }

    const { data: updated, error } = await admin
      .from("comments")
      .update({ status: parsed.data.status })
      .eq("id", commentId)
      .select("*")
      .single();

    if (error || !updated) {
      return jsonError("ไม่สามารถอัปเดตสถานะความคิดเห็นได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "comment_status_change",
      "comment",
      commentId,
      {
        post_id: existing.post_id,
        previous_status: existing.status,
        next_status: parsed.data.status,
      },
    );

    return jsonOk({ comment: updated });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/comments/[id] PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการจัดการความคิดเห็น", 500, "INTERNAL_ERROR");
  }
}
