import { authErrorToResponse, requireAdmin, writeAuditLog } from "@/lib/auth";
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
import { adminExpertActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireAdmin();

    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const allowedStatuses = new Set(["pending", "approved", "rejected", "revoked"]);

    const admin = createAdminSupabaseClient();
    let appQuery = admin
      .from("expert_applications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (statusParam && allowedStatuses.has(statusParam)) {
      appQuery = appQuery.eq("status", statusParam);
    }

    const [appsRes, categoriesRes] = await Promise.all([
      appQuery,
      admin.from("categories").select("id, slug, name_th"),
    ]);

    if (appsRes.error) {
      return jsonError("ไม่สามารถโหลดคำขอรับรองผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    const categoryMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (cat) => [cat.id, cat],
      ),
    );

    const rows = (appsRes.data ?? []) as Array<{
      id: string;
      user_id: string;
      category_id: string;
      evidence_paths: string[] | null;
      [key: string]: unknown;
    }>;

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const applicantMap = new Map<
      string,
      { id: string; display_name: string; avatar_url: string | null; role: string }
    >();
    if (userIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, display_name, avatar_url, role")
        .in("id", userIds);
      for (const p of (profiles ?? []) as Array<{
        id: string;
        display_name: string;
        avatar_url: string | null;
        role: string;
      }>) {
        applicantMap.set(p.id, p);
      }
    }

    const applications = rows.map(({ evidence_paths, ...rest }) => ({
      ...rest,
      evidence_paths: [] as string[],
      evidence_count: Array.isArray(evidence_paths) ? evidence_paths.length : 0,
      applicant: applicantMap.get(rest.user_id) ?? undefined,
      category: categoryMap.get(rest.category_id) ?? undefined,
    }));

    return jsonOk({ applications });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/experts GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดคำขอรับรองผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-expert-action", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminExpertActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const { application_id, action, admin_note } = parsed.data;
    const admin = createAdminSupabaseClient();

    const { data: app } = await admin
      .from("expert_applications")
      .select("id, user_id, category_id, status")
      .eq("id", application_id)
      .maybeSingle();

    if (!app) {
      return jsonError("ไม่พบคำขอรับรองผู้เชี่ยวชาญที่ระบุ", 404, "NOT_FOUND");
    }

    const nowIso = new Date().toISOString();
    const nextStatus =
      action === "approve" ? "approved" : action === "reject" ? "rejected" : "revoked";

    if (action === "approve") {
      const { error: domainError } = await admin.from("expert_domains").upsert(
        {
          user_id: app.user_id,
          category_id: app.category_id,
          granted_by: actor.id,
          is_active: true,
          granted_at: nowIso,
          revoked_at: null,
        },
        { onConflict: "user_id,category_id" },
      );

      if (domainError) {
        return jsonError("ไม่สามารถเปิดใช้งานสิทธิ์ผู้เชี่ยวชาญได้", 500, "DB_ERROR");
      }
    } else if (action === "revoke") {
      const { error: domainError } = await admin
        .from("expert_domains")
        .update({ is_active: false, revoked_at: nowIso })
        .eq("user_id", app.user_id)
        .eq("category_id", app.category_id);

      if (domainError) {
        return jsonError("ไม่สามารถเพิกถอนสิทธิ์ผู้เชี่ยวชาญได้", 500, "DB_ERROR");
      }

      const { error: syncApprovedError } = await admin
        .from("expert_applications")
        .update({
          status: "revoked",
          admin_note: admin_note || null,
          reviewed_by: actor.id,
          reviewed_at: nowIso,
        })
        .eq("user_id", app.user_id)
        .eq("category_id", app.category_id)
        .eq("status", "approved");

      if (syncApprovedError) {
        return jsonError("ไม่สามารถซิงก์สถานะคำขอผู้เชี่ยวชาญได้", 500, "DB_ERROR");
      }
    }

    const { data: updated, error: updateError } = await admin
      .from("expert_applications")
      .update({
        status: nextStatus,
        admin_note: admin_note || null,
        reviewed_by: actor.id,
        reviewed_at: nowIso,
      })
      .eq("id", application_id)
      .select("*")
      .single();

    if (updateError || !updated) {
      return jsonError("ไม่สามารถอัปเดตสถานะคำขอรับรองได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      `expert_application_${action}`,
      "expert_application",
      application_id,
      {
        applicant_id: app.user_id,
        category_id: app.category_id,
        previous_status: app.status,
        next_status: nextStatus,
      },
    );

    return jsonOk({ application: updated });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/experts PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการพิจารณาคำขอผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}
