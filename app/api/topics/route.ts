import { randomBytes } from "node:crypto";
import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import { DEMO_TOPICS } from "@/lib/demo-fallback";
import {
  formatZodError,
  isPgUniqueViolation,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  readBoundedJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { loadPublishedPostCountsByTopic } from "@/lib/server-data";
import { isServiceRoleConfigured } from "@/lib/supabase/env";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { proposeTopicSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function generateSafeSlug(title: string, providedSlug?: string): string {
  if (providedSlug) return providedSlug;

  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const suffix = randomBytes(4).toString("hex");
  if (ascii.length >= 2) {
    return `${ascii}-${suffix}`.slice(0, 80);
  }
  return `topic-${suffix}`;
}

export async function GET() {
  try {
    if (!isServiceRoleConfigured()) {
      const demoCounts = await loadPublishedPostCountsByTopic();
      const topics = DEMO_TOPICS.map((topic) => ({
        ...topic,
        post_count: topic.post_count ?? demoCounts.get(topic.id) ?? 0,
      }));
      return jsonOk({ topics, demoMode: true });
    }

    const admin = createAdminSupabaseClient();
    const [topicsRes, topicPostCounts] = await Promise.all([
      admin
        .from("topics")
        .select(
          "id, category_id, slug, title_th, description, status, merged_into_id, created_at, updated_at",
        )
        .eq("status", "approved")
        .order("title_th", { ascending: true }),
      loadPublishedPostCountsByTopic(),
    ]);

    if (topicsRes.error) {
      return jsonError("ไม่สามารถโหลดรายการหัวข้อได้", 500, "DB_ERROR");
    }

    const topics = ((topicsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      ...row,
      proposed_by: null,
      post_count:
        typeof row.id === "string" ? (topicPostCounts.get(row.id) ?? 0) : 0,
    }));

    return jsonOk({ topics, demoMode: false });
  } catch (error) {
    console.error("[api/topics GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดหัวข้อ", 500, "INTERNAL_ERROR");
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("topic-propose", user.id, 10, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = proposeTopicSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: category } = await admin
      .from("categories")
      .select("id, is_active")
      .eq("id", parsed.data.category_id)
      .maybeSingle();

    if (!category || !category.is_active) {
      return jsonError("ไม่พบหมวดหมู่ที่เลือกหรือหมวดหมู่ถูกปิดใช้งาน", 400, "INVALID_CATEGORY");
    }

    const slug = generateSafeSlug(parsed.data.title_th, parsed.data.slug);

    const { data, error } = await admin
      .from("topics")
      .insert({
        category_id: parsed.data.category_id,
        slug,
        title_th: parsed.data.title_th,
        description: parsed.data.description,
        status: "pending",
        proposed_by: user.id,
      })
      .select("*")
      .single();

    if (error) {
      if (isPgUniqueViolation(error)) {
        return jsonError("รหัสย่อ (slug) หัวข้อนี้ถูกใช้งานแล้ว", 409, "DUPLICATE_SLUG");
      }
      return jsonError("ไม่สามารถส่งข้อเสนอหัวข้อได้", 500, "DB_ERROR");
    }

    return jsonOk({ topic: data }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/topics POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการเสนอหัวข้อใหม่", 500, "INTERNAL_ERROR");
  }
}
