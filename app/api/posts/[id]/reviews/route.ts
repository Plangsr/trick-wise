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
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { createReviewSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("review-upsert", user.id, 30, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = createReviewSchema.safeParse(body);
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
      return jsonError("ไม่พบโพสต์ทริกที่เปิดรับรีวิว", 404, "NOT_FOUND");
    }

    const uniqueTagIds = Array.from(new Set(parsed.data.reviewer_niche_tag_ids));
    if (uniqueTagIds.length > 0) {
      const { data: validTags } = await admin
        .from("niche_tags")
        .select("id")
        .in("id", uniqueTagIds)
        .eq("is_active", true);
      if (!validTags || validTags.length !== uniqueTagIds.length) {
        return jsonError("แท็กบริบทผู้รีวิวบางรายการไม่ถูกต้อง", 400, "INVALID_TAGS");
      }
    }

    const { data: review, error } = await admin
      .from("reviews")
      .upsert(
        {
          post_id: postId,
          user_id: user.id,
          practicality_score: parsed.data.practicality_score,
          ease_score: parsed.data.ease_score,
          tried_and_worked: parsed.data.tried_and_worked,
          reviewer_niche_tag_ids: uniqueTagIds,
          comment: parsed.data.comment,
        },
        { onConflict: "post_id,user_id" },
      )
      .select("*")
      .single();

    if (error || !review) {
      return jsonError("ไม่สามารถบันทึกรีวิวได้", 500, "DB_ERROR");
    }

    return jsonOk({ review });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/posts/[id]/reviews POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการบันทึกรีวิว", 500, "INTERNAL_ERROR");
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Allow suspended/banned users to delete their own review (PDPA § 33)
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("review-delete", user.id, 20, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: deleted, error } = await admin
      .from("reviews")
      .delete()
      .eq("post_id", postId)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error) {
      return jsonError("ไม่สามารถลบรีวิวได้", 500, "DB_ERROR");
    }
    if (!deleted) {
      return jsonError("ไม่พบรีวิวของคุณสำหรับโพสต์นี้", 404, "NOT_FOUND");
    }

    return jsonOk({ deleted: true, id: deleted.id });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/posts/[id]/reviews DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบรีวิว", 500, "INTERNAL_ERROR");
  }
}
