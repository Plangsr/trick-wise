import { authErrorToResponse, requireStaff, writeAuditLog } from "@/lib/auth";
import {
  formatZodError,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  readBoundedJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { adminTopicActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireStaff();

    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const allowedStatuses = new Set(["approved", "pending", "merged", "rejected"]);

    const admin = createAdminSupabaseClient();
    let topicQuery = admin
      .from("topics")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (statusParam && allowedStatuses.has(statusParam)) {
      topicQuery = topicQuery.eq("status", statusParam);
    }

    const [topicsRes, categoriesRes, postsRes] = await Promise.all([
      topicQuery,
      admin.from("categories").select("id, slug, name_th"),
      admin.from("posts").select("topic_id"),
    ]);

    if (topicsRes.error) {
      return jsonError("ไม่สามารถโหลดรายการหัวข้อได้", 500, "DB_ERROR");
    }

    const categoryMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (cat) => [cat.id, cat],
      ),
    );

    const postCountByTopic = new Map<string, number>();
    for (const row of (postsRes.data ?? []) as Array<{ topic_id: string }>) {
      postCountByTopic.set(row.topic_id, (postCountByTopic.get(row.topic_id) ?? 0) + 1);
    }

    const rows = (topicsRes.data ?? []) as Array<{
      id: string;
      category_id: string;
      proposed_by: string | null;
      [key: string]: unknown;
    }>;

    const proposerIds = Array.from(
      new Set(rows.map((t) => t.proposed_by).filter((id): id is string => Boolean(id))),
    );
    const proposerMap = new Map<string, { id: string; display_name: string }>();
    if (proposerIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, display_name")
        .in("id", proposerIds);
      for (const p of (profiles ?? []) as Array<{ id: string; display_name: string }>) {
        proposerMap.set(p.id, p);
      }
    }

    const topics = rows.map((row) => ({
      ...row,
      category: categoryMap.get(row.category_id) ?? null,
      proposer: row.proposed_by ? proposerMap.get(row.proposed_by) ?? null : null,
      post_count: postCountByTopic.get(row.id) ?? 0,
    }));

    return jsonOk({ topics });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/topics GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดรายการหัวข้อ", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireStaff();

    const rl = checkRateLimit("admin-topic-action", actor.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminTopicActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const { topic_id, action, merged_into_id } = parsed.data;
    const admin = createAdminSupabaseClient();

    const { data: sourceTopic } = await admin
      .from("topics")
      .select("id, category_id, slug, title_th, status")
      .eq("id", topic_id)
      .maybeSingle();

    if (!sourceTopic) {
      return jsonError("ไม่พบหัวข้อที่ระบุ", 404, "NOT_FOUND");
    }

    if (action === "approve") {
      const { data: updated, error } = await admin
        .from("topics")
        .update({ status: "approved", merged_into_id: null })
        .eq("id", topic_id)
        .select("*")
        .single();
      if (error || !updated) {
        return jsonError("ไม่สามารถอนุมัติหัวข้อได้", 500, "DB_ERROR");
      }

      await writeAuditLog(
        { id: actor.id, role: actor.role },
        "topic_approve",
        "topic",
        topic_id,
        { previous_status: sourceTopic.status, slug: sourceTopic.slug },
      );

      return jsonOk({ topic: updated, migratedPostsCount: 0 });
    }

    if (action === "reject") {
      const { data: updated, error } = await admin
        .from("topics")
        .update({ status: "rejected", merged_into_id: null })
        .eq("id", topic_id)
        .select("*")
        .single();
      if (error || !updated) {
        return jsonError("ไม่สามารถปฏิเสธหัวข้อได้", 500, "DB_ERROR");
      }

      await writeAuditLog(
        { id: actor.id, role: actor.role },
        "topic_reject",
        "topic",
        topic_id,
        { previous_status: sourceTopic.status, slug: sourceTopic.slug },
      );

      return jsonOk({ topic: updated, migratedPostsCount: 0 });
    }

    // Merge action: validate target topic, migrate posts, then mark source topic merged
    if (!merged_into_id || merged_into_id === topic_id) {
      return jsonError("กรุณาระบุหัวข้อปลายทางที่ถูกต้อง", 400, "INVALID_MERGE_TARGET");
    }

    const { data: targetTopic } = await admin
      .from("topics")
      .select("id, category_id, slug, status")
      .eq("id", merged_into_id)
      .maybeSingle();

    if (!targetTopic || targetTopic.status !== "approved") {
      return jsonError(
        "หัวข้อปลายทางที่ต้องการรวมต้องมีอยู่จริงและมีสถานะอนุมัติแล้ว",
        400,
        "INVALID_MERGE_TARGET",
      );
    }

    const { data: migratedPosts, error: migrateError } = await admin
      .from("posts")
      .update({
        topic_id: targetTopic.id,
        category_id: targetTopic.category_id,
      })
      .eq("topic_id", topic_id)
      .select("id");

    if (migrateError) {
      return jsonError("ไม่สามารถย้ายโพสต์ไปยังหัวข้อปลายทางได้", 500, "DB_ERROR");
    }

    const migratedPostsCount = Array.isArray(migratedPosts) ? migratedPosts.length : 0;

    const { data: updated, error: updateError } = await admin
      .from("topics")
      .update({
        status: "merged",
        merged_into_id: targetTopic.id,
      })
      .eq("id", topic_id)
      .select("*")
      .single();

    if (updateError || !updated) {
      return jsonError("ไม่สามารถปรับสถานะหัวข้อที่รวมแล้วได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "topic_merge",
      "topic",
      topic_id,
      {
        source_slug: sourceTopic.slug,
        target_topic_id: targetTopic.id,
        target_slug: targetTopic.slug,
        migrated_posts_count: migratedPostsCount,
      },
    );

    return jsonOk({ topic: updated, migratedPostsCount });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/topics PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการจัดการหัวข้อ", 500, "INTERNAL_ERROR");
  }
}
