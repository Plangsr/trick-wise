import { authErrorToResponse, requireAuthUser, writeAuditLog } from "@/lib/auth";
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
import { expertNoteSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("expert-note-create", user.id, 15, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: post } = await admin
      .from("posts")
      .select("id, category_id, status")
      .eq("id", postId)
      .maybeSingle();

    if (!post) {
      return jsonError("ไม่พบโพสต์ทริกที่ต้องการ", 404, "NOT_FOUND");
    }

    // Verify LIVE active expert_domains match post.category_id, or caller is admin
    let authorized = user.role === "admin";
    if (!authorized) {
      const { data: domain } = await admin
        .from("expert_domains")
        .select("is_active")
        .eq("user_id", user.id)
        .eq("category_id", post.category_id)
        .eq("is_active", true)
        .maybeSingle();
      authorized = Boolean(domain?.is_active);
    }

    if (!authorized) {
      return jsonError(
        "เฉพาะผู้เชี่ยวชาญที่ผ่านการรับรองในหมวดหมู่นี้ หรือ Admin เท่านั้นที่เพิ่มหมายเหตุได้",
        403,
        "FORBIDDEN",
      );
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = expertNoteSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const { data: note, error } = await admin
      .from("expert_notes")
      .insert({
        post_id: postId,
        expert_id: user.id,
        note_type: parsed.data.note_type,
        body: parsed.data.body,
      })
      .select("*")
      .single();

    if (error || !note) {
      return jsonError("ไม่สามารถบันทึกหมายเหตุผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    if (user.role === "admin") {
      await writeAuditLog(
        { id: user.id, role: user.role },
        "create_expert_note",
        "expert_note",
        note.id,
        { post_id: postId, note_type: parsed.data.note_type },
      );
    }

    return jsonOk(
      {
        note: {
          ...note,
          expert: {
            id: user.id,
            display_name: user.displayName,
            avatar_url: user.avatarUrl,
            role: user.role,
          },
        },
      },
      201,
    );
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/posts/[id]/expert-notes POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการบันทึกหมายเหตุผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}
