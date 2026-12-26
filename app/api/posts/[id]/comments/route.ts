import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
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
import { getSiteSettings } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { createCommentSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("comment-create", user.id, 20, 60_000 * 5);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { settings } = await getSiteSettings();
    if (!settings.allow_comments && !user.isAdmin) {
      return jsonError("ขณะนี้ปิดรับความคิดเห็นชั่วคราว", 403, "FEATURE_DISABLED");
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = createCommentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: post } = await admin
      .from("posts")
      .select("id, status")
      .eq("id", postId)
      .maybeSingle();

    if (!post || post.status !== "published") {
      return jsonError("ไม่พบโพสต์ทริกที่ต้องการแสดงความคิดเห็น", 404, "NOT_FOUND");
    }

    if (parsed.data.parent_id) {
      const { data: parent } = await admin
        .from("comments")
        .select("id, post_id, status")
        .eq("id", parsed.data.parent_id)
        .maybeSingle();

      if (!parent || parent.post_id !== postId || parent.status !== "published") {
        return jsonError("ความคิดเห็นที่ต้องการตอบกลับไม่ถูกต้อง", 400, "INVALID_PARENT");
      }
    }

    const { data: comment, error } = await admin
      .from("comments")
      .insert({
        post_id: postId,
        user_id: user.id,
        parent_id: parsed.data.parent_id,
        body: parsed.data.body,
        status: "published",
      })
      .select("*")
      .single();

    if (error || !comment) {
      return jsonError("ไม่สามารถบันทึกความคิดเห็นได้", 500, "DB_ERROR");
    }

    return jsonOk(
      {
        comment: {
          ...comment,
          author: {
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
    console.error("[api/posts/[id]/comments POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการส่งความคิดเห็น", 500, "INTERNAL_ERROR");
  }
}
