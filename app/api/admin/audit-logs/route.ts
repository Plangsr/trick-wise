import { authErrorToResponse, requireAdmin } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    // Strictly Admin ONLY — sub_admin is forbidden from reading audit logs
    await requireAdmin();

    const url = new URL(req.url);
    const limitRaw = url.searchParams.get("limit");
    const limitParsed = limitRaw ? Number(limitRaw) : 100;
    const limit = Number.isFinite(limitParsed)
      ? Math.min(200, Math.max(1, Math.floor(limitParsed)))
      : 100;

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("admin_audit_logs")
      .select("id, actor_id, actor_role, action, target_type, target_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return jsonError("ไม่สามารถโหลดประวัติการทำงานผู้ดูแลระบบได้", 500, "DB_ERROR");
    }

    const rows = (data ?? []) as Array<{
      id: string;
      actor_id: string | null;
      actor_role: string;
      action: string;
      target_type: string;
      target_id: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
    }>;

    const actorIds = Array.from(
      new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id))),
    );
    const actorMap = new Map<string, { id: string; display_name: string; role: string }>();
    if (actorIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, display_name, role")
        .in("id", actorIds);
      for (const p of (profiles ?? []) as Array<{
        id: string;
        display_name: string;
        role: string;
      }>) {
        actorMap.set(p.id, p);
      }
    }

    const logs = rows.map((row) => ({
      ...row,
      actor: row.actor_id ? actorMap.get(row.actor_id) ?? null : null,
    }));

    return jsonOk({ logs });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/audit-logs GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดประวัติการทำงานผู้ดูแลระบบ", 500, "INTERNAL_ERROR");
  }
}
