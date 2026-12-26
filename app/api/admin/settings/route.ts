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
import { getSiteSettings } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { adminSiteSettingsSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Strictly Admin ONLY
    await requireAdmin();

    const { settings } = await getSiteSettings();
    return jsonOk({ settings });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/settings GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถโหลดการตั้งค่าเว็บไซต์ได้", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    // Strictly Admin ONLY
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-settings-update", actor.id, 20, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminSiteSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: settings, error } = await admin
      .from("site_settings")
      .upsert(
        {
          id: 1,
          ...parsed.data,
          updated_by: actor.id,
        },
        { onConflict: "id" },
      )
      .select("*")
      .single();

    if (error || !settings) {
      return jsonError("ไม่สามารถบันทึกการตั้งค่าเว็บไซต์ได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "site_settings_update",
      "site_settings",
      "1",
      {
        bayesian_m: parsed.data.bayesian_m,
        allow_new_posts: parsed.data.allow_new_posts,
        allow_expert_applications: parsed.data.allow_expert_applications,
        allow_comments: parsed.data.allow_comments,
        announcement_enabled: parsed.data.announcement_enabled,
      },
    );

    return jsonOk({ settings });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/settings PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการบันทึกการตั้งค่าเว็บไซต์", 500, "INTERNAL_ERROR");
  }
}
