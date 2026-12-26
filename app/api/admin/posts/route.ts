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
import { adminPostActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTION_TO_STATUS = {
  publish: "published",
  hide: "hidden",
  remove: "removed",
} as const;

export async function GET(req: Request) {
  try {
    await requireStaff();

    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const allowedStatuses = new Set(["published", "hidden", "removed"]);
    const rawQ = url.searchParams.get("q")?.trim().slice(0, 120) ?? "";
    const safeQ = rawQ.replace(/[\\%_]/g, (ch) => `\\${ch}`);

    const admin = createAdminSupabaseClient();
    let postQuery = admin
      .from("posts")
      .select(
        "id, topic_id, category_id, author_id, title, summary, status, moderation_note, is_demo, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(400);

    if (statusParam && allowedStatuses.has(statusParam)) {
      postQuery = postQuery.eq("status", statusParam);
    }

    if (safeQ.length > 0) {
      postQuery = postQuery.ilike("title", `%${safeQ}%`);
    }

    const [postsRes, categoriesRes, topicsRes] = await Promise.all([
      postQuery,
      admin.from("categories").select("id, slug, name_th"),
      admin.from("topics").select("id, slug, title_th"),
    ]);

    if (postsRes.error) {
      return jsonError("ไม่สามารถโหลดรายการโพสต์ได้", 500, "DB_ERROR");
    }

    const categoryMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (cat) => [cat.id, cat],
      ),
    );
    const topicMap = new Map<string, { id: string; slug: string; title_th: string }>(
      ((topicsRes.data ?? []) as Array<{ id: string; slug: string; title_th: string }>).map(
        (topic) => [topic.id, topic],
      ),
    );

    const rows = (postsRes.data ?? []) as Array<{
      id: string;
      category_id: string;
      topic_id: string;
      author_id: string | null;
      [key: string]: unknown;
    }>;

    const authorIds = Array.from(
      new Set(rows.map((p) => p.author_id).filter((id): id is string => Boolean(id))),
    );
    const authorMap = new Map<string, { id: string; display_name: string; role: string }>();
    if (authorIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, display_name, role")
        .in("id", authorIds);
      for (const p of (profiles ?? []) as Array<{
        id: string;
        display_name: string;
        role: string;
      }>) {
        authorMap.set(p.id, p);
      }
    }

    const posts = rows.map((row) => ({
      ...row,
      category: categoryMap.get(row.category_id) ?? null,
      topic: topicMap.get(row.topic_id) ?? null,
      author: row.author_id ? authorMap.get(row.author_id) ?? null : null,
    }));

    return jsonOk({ posts });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/posts GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดรายการโพสต์", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireStaff();

    const rl = checkRateLimit("admin-post-action", actor.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminPostActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const nextStatus = ACTION_TO_STATUS[parsed.data.action];
    const admin = createAdminSupabaseClient();

    const { data: existing } = await admin
      .from("posts")
      .select("id, status, author_id")
      .eq("id", parsed.data.post_id)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบโพสต์ที่ระบุ", 404, "NOT_FOUND");
    }

    const { data: updated, error } = await admin
      .from("posts")
      .update({
        status: nextStatus,
        moderation_note: parsed.data.moderation_note || null,
      })
      .eq("id", parsed.data.post_id)
      .select(
        "id, topic_id, category_id, author_id, title, status, moderation_note, updated_at",
      )
      .single();

    if (error || !updated) {
      return jsonError("ไม่สามารถอัปเดตสถานะโพสต์ได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      `post_${parsed.data.action}`,
      "post",
      parsed.data.post_id,
      {
        previous_status: existing.status,
        next_status: nextStatus,
        has_moderation_note: Boolean(parsed.data.moderation_note),
      },
    );

    return jsonOk({ post: updated });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/posts PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการจัดการโพสต์", 500, "INTERNAL_ERROR");
  }
}
