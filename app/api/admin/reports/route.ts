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
import { adminReportActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
      [key: string]: unknown;
    }>;

    const userIds = Array.from(
      new Set(
        rows.flatMap((r) =>
          [r.reporter_id, r.resolved_by].filter((id): id is string => Boolean(id)),
        ),
      ),
    );

    const profileMap = new Map<string, { id: string; display_name: string; role: string }>();
    if (userIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, display_name, role")
        .in("id", userIds);
      for (const p of (profiles ?? []) as Array<{
        id: string;
        display_name: string;
        role: string;
      }>) {
        profileMap.set(p.id, p);
      }
    }

    const reports = rows.map((row) => ({
      ...row,
      reporter: row.reporter_id ? profileMap.get(row.reporter_id) ?? null : null,
      resolver: row.resolved_by ? profileMap.get(row.resolved_by) ?? null : null,
    }));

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
