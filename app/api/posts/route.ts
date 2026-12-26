import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import { APP_LIMITS } from "@/lib/constants";
import {
  formatZodError,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  readBoundedJson,
} from "@/lib/http";
import { isOwnedStoragePath } from "@/lib/image-validation";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSiteSettings, listRankedPosts } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import { createPostSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const sort = url.searchParams.get("sort");
    const category = url.searchParams.get("category");
    const topic = url.searchParams.get("topic");
    const niche = url.searchParams.get("niche");
    const hasResearchRaw = url.searchParams.get("hasResearch");
    const hasResearch = hasResearchRaw === "true" || hasResearchRaw === "1";
    const q = url.searchParams.get("q")?.slice(0, 120) ?? null;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : APP_LIMITS.MAX_PAGE_SIZE;
    const offsetRaw = url.searchParams.get("offset");
    const offset = offsetRaw ? Number(offsetRaw) : 0;

    const result = await listRankedPosts({
      sort,
      category,
      topic,
      niche,
      hasResearch,
      q,
      limit: Number.isFinite(limit) ? limit : APP_LIMITS.MAX_PAGE_SIZE,
      offset: Number.isFinite(offset) && offset >= 0 ? offset : 0,
    });

    return jsonOk(result);
  } catch (error) {
    console.error("[api/posts GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถโหลดรายการทริกได้", 500, "INTERNAL_ERROR");
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("post-create", user.id, 10, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { settings } = await getSiteSettings();
    if (!settings.allow_new_posts && !user.isAdmin) {
      return jsonError(
        "ขณะนี้ปิดรับการเผยแพร่โพสต์ทริกใหม่ชั่วคราว",
        403,
        "FEATURE_DISABLED",
      );
    }

    const body = await readBoundedJson(req, 65_536);
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const payload = parsed.data;

    // Validate ownership & safety of every uploaded image storage_path
    for (const img of payload.images) {
      if (!isOwnedStoragePath(img.storage_path, user.id, ["png", "jpg", "webp"])) {
        return jsonError(
          "ที่อยู่รูปภาพไม่ถูกต้องหรือไม่ได้อัปโหลดโดยบัญชีของคุณ",
          403,
          "INVALID_IMAGE_PATH",
        );
      }
    }

    const admin = createAdminSupabaseClient();

    // Verify topic exists and is approved; derive category_id authoritatively from DB
    const { data: topic } = await admin
      .from("topics")
      .select("id, category_id, status")
      .eq("id", payload.topic_id)
      .maybeSingle();

    if (!topic || topic.status !== "approved") {
      return jsonError("หัวข้อที่เลือกไม่พบหรือยังไม่ได้รับการอนุมัติ", 400, "INVALID_TOPIC");
    }

    const uniqueTagIds = Array.from(new Set(payload.niche_tag_ids));
    if (uniqueTagIds.length > 0) {
      const { data: validTags } = await admin
        .from("niche_tags")
        .select("id")
        .in("id", uniqueTagIds)
        .eq("is_active", true);

      if (!validTags || validTags.length !== uniqueTagIds.length) {
        return jsonError("แท็กกลุ่มเฉพาะบางรายการไม่ถูกต้องหรือถูกปิดใช้งาน", 400, "INVALID_TAGS");
      }
    }

    const { data: createdPost, error: postError } = await admin
      .from("posts")
      .insert({
        topic_id: topic.id,
        category_id: topic.category_id,
        author_id: user.id,
        title: payload.title,
        summary: payload.summary,
        steps_markdown: payload.steps_markdown,
        best_for: payload.best_for,
        limitations: payload.limitations,
        status: "published",
        is_demo: false,
      })
      .select("*")
      .single();

    if (postError || !createdPost) {
      return jsonError("ไม่สามารถสร้างโพสต์ทริกได้", 500, "DB_ERROR");
    }

    try {
      if (payload.images.length > 0) {
        const imageRows = payload.images.map((img, index) => ({
          post_id: createdPost.id,
          storage_path: img.storage_path,
          alt_text: img.alt_text,
          sort_order: img.sort_order ?? index,
        }));
        const { error: imgErr } = await admin.from("post_images").insert(imageRows);
        if (imgErr) throw new Error(`post_images: ${imgErr.message}`);
      }

      if (uniqueTagIds.length > 0) {
        const tagRows = uniqueTagIds.map((niche_tag_id) => ({
          post_id: createdPost.id,
          niche_tag_id,
        }));
        const { error: tagErr } = await admin.from("post_niche_tags").insert(tagRows);
        if (tagErr) throw new Error(`post_niche_tags: ${tagErr.message}`);
      }

      if (payload.references.length > 0) {
        const refRows = payload.references.map((ref, index) => ({
          post_id: createdPost.id,
          ref_type: ref.ref_type,
          title: ref.title,
          authors: ref.authors,
          publication_year: ref.publication_year,
          source_name: ref.source_name,
          url: ref.url ? sanitizeHttpUrl(ref.url) : null,
          doi: ref.doi,
          notes: ref.notes,
          sort_order: index,
        }));
        const { error: refErr } = await admin.from("post_references").insert(refRows);
        if (refErr) throw new Error(`post_references: ${refErr.message}`);
      }
    } catch (childErr) {
      // Roll back orphan post cleanly
      await admin.from("posts").delete().eq("id", createdPost.id);
      console.error(
        "[api/posts POST] child insert failed:",
        childErr instanceof Error ? childErr.message : "unknown",
      );
      return jsonError("ไม่สามารถบันทึกรายละเอียดประกอบโพสต์ได้", 500, "DB_ERROR");
    }

    return jsonOk({ post: createdPost }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/posts POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการสร้างโพสต์ทริก", 500, "INTERNAL_ERROR");
  }
}
