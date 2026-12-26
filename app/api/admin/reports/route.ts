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
import { adminReportActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function truncatePreview(text: string | null | undefined, maxLen = 140): string | null {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function GET(req: Request) {
  try {
    await requireStaff();

    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const allowedStatuses = new Set(["open", "resolved", "dismissed"]);

    const admin = createAdminSupabaseClient();
    let query = admin
      .from("reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (statusParam && allowedStatuses.has(statusParam)) {
      query = query.eq("status", statusParam);
    }

    const { data, error } = await query;
    if (error) {
      return jsonError("ไม่สามารถโหลดรายการแจ้งรายงานได้", 500, "DB_ERROR");
    }

    const rows = (data ?? []) as Array<{
      id: string;
      reporter_id: string | null;
      resolved_by: string | null;
      target_type: string;
      target_id: string;
      [key: string]: unknown;
    }>;

    const userIds = Array.from(
      new Set(
        rows.flatMap((r) =>
          [r.reporter_id, r.resolved_by].filter((id): id is string => Boolean(id)),
        ),
      ),
    );

    const postTargetIds: string[] = [];
    const commentTargetIds: string[] = [];
    const reviewTargetIds: string[] = [];
    const referenceTargetIds: string[] = [];

    for (const r of rows) {
      const validId = parseUuidParam(r.target_id);
      if (!validId) continue;
      if (r.target_type === "post") postTargetIds.push(validId);
      else if (r.target_type === "comment") commentTargetIds.push(validId);
      else if (r.target_type === "review") reviewTargetIds.push(validId);
      else if (r.target_type === "reference") referenceTargetIds.push(validId);
    }

    const uniquePosts = Array.from(new Set(postTargetIds));
    const uniqueComments = Array.from(new Set(commentTargetIds));
    const uniqueReviews = Array.from(new Set(reviewTargetIds));
    const uniqueReferences = Array.from(new Set(referenceTargetIds));

    const [profilesRes, postsRes, commentsRes, reviewsRes, referencesRes] =
      await Promise.all([
        userIds.length > 0
          ? admin.from("profiles").select("id, display_name, role").in("id", userIds)
          : Promise.resolve({ data: [] }),
        uniquePosts.length > 0
          ? admin.from("posts").select("id, title, summary").in("id", uniquePosts)
          : Promise.resolve({ data: [] }),
        uniqueComments.length > 0
          ? admin.from("comments").select("id, post_id, body").in("id", uniqueComments)
          : Promise.resolve({ data: [] }),
        uniqueReviews.length > 0
          ? admin
              .from("reviews")
              .select("id, post_id, practicality_score, ease_score, comment")
              .in("id", uniqueReviews)
          : Promise.resolve({ data: [] }),
        uniqueReferences.length > 0
          ? admin
              .from("post_references")
              .select("id, post_id, title, source_name")
              .in("id", uniqueReferences)
          : Promise.resolve({ data: [] }),
      ]);

    const profileMap = new Map<string, { id: string; display_name: string; role: string }>();
    for (const p of (profilesRes.data ?? []) as Array<{
      id: string;
      display_name: string;
      role: string;
    }>) {
      profileMap.set(p.id, p);
    }

    const targetMetaMap = new Map<
      string,
      { post_id: string | null; target_preview: string | null }
    >();

    for (const p of (postsRes.data ?? []) as Array<{
      id: string;
      title: string;
      summary: string;
    }>) {
      targetMetaMap.set(`post:${p.id.toLowerCase()}`, {
        post_id: p.id,
        target_preview: truncatePreview(p.title || p.summary),
      });
    }

    for (const c of (commentsRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      body: string;
    }>) {
      targetMetaMap.set(`comment:${c.id.toLowerCase()}`, {
        post_id: c.post_id,
        target_preview: truncatePreview(c.body),
      });
    }

    for (const r of (reviewsRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      practicality_score: number;
      ease_score: number;
      comment: string;
    }>) {
      const reviewText = r.comment?.trim()
        ? r.comment
        : `คะแนนใช้ได้จริง ${r.practicality_score}/5 • ทำตามง่าย ${r.ease_score}/5`;
      targetMetaMap.set(`review:${r.id.toLowerCase()}`, {
        post_id: r.post_id,
        target_preview: truncatePreview(reviewText),
      });
    }

    for (const ref of (referencesRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      title: string;
      source_name: string;
    }>) {
      const refText = ref.source_name?.trim()
        ? `${ref.title} (${ref.source_name.trim()})`
        : ref.title;
      targetMetaMap.set(`reference:${ref.id.toLowerCase()}`, {
        post_id: ref.post_id,
        target_preview: truncatePreview(refText),
      });
    }

    const reports = rows.map((row) => {
      const key = `${row.target_type}:${String(row.target_id ?? "").toLowerCase()}`;
      const resolvedMeta = targetMetaMap.get(key);
      return {
        ...row,
        post_id: resolvedMeta?.post_id ?? null,
        target_preview: resolvedMeta?.target_preview ?? null,
        reporter: row.reporter_id ? profileMap.get(row.reporter_id) ?? null : null,
        resolver: row.resolved_by ? profileMap.get(row.resolved_by) ?? null : null,
      };
    });

    return jsonOk({ reports });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/reports GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดรายการรายงาน", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireStaff();

    const rl = checkRateLimit("admin-report-action", actor.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminReportActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const nextStatus = parsed.data.action === "resolve" ? "resolved" : "dismissed";
    const admin = createAdminSupabaseClient();

    const { data: existing } = await admin
      .from("reports")
      .select("id, target_type, target_id, status")
      .eq("id", parsed.data.report_id)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบรายการแจ้งรายงานที่ระบุ", 404, "NOT_FOUND");
    }

    const { data: updated, error } = await admin
      .from("reports")
      .update({
        status: nextStatus,
        resolution_note: parsed.data.resolution_note || null,
        resolved_by: actor.id,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.report_id)
      .select("*")
      .single();

    if (error || !updated) {
      return jsonError("ไม่สามารถอัปเดตสถานะรายงานได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      `report_${parsed.data.action}`,
      "report",
      parsed.data.report_id,
      {
        target_type: existing.target_type,
        target_id: existing.target_id,
        previous_status: existing.status,
        next_status: nextStatus,
      },
    );

    return jsonOk({ report: updated });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/reports PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการจัดการรายงาน", 500, "INTERNAL_ERROR");
  }
}
