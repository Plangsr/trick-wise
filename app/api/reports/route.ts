import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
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
import { createReportSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TARGET_TABLE_MAP = {
  post: "posts",
  comment: "comments",
  review: "reviews",
  reference: "post_references",
} as const;

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("report-create", user.id, 15, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = createReportSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const targetTable = TARGET_TABLE_MAP[parsed.data.target_type];
    const { data: targetRow } = await admin
      .from(targetTable)
      .select("id")
      .eq("id", parsed.data.target_id)
      .maybeSingle();

    if (!targetRow) {
      return jsonError("ไม่พบรายการที่คุณต้องการแจ้งรายงาน", 404, "TARGET_NOT_FOUND");
    }

    const { data: report, error } = await admin
      .from("reports")
      .insert({
        reporter_id: user.id,
        target_type: parsed.data.target_type,
        target_id: parsed.data.target_id,
        reason: parsed.data.reason,
        details: parsed.data.details,
        status: "open",
      })
      .select("*")
      .single();

    if (error || !report) {
      return jsonError("ไม่สามารถบันทึกรายงานได้", 500, "DB_ERROR");
    }

    return jsonOk({ report }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/reports POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการส่งรายงาน", 500, "INTERNAL_ERROR");
  }
}
