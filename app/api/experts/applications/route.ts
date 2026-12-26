import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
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
import { getSiteSettings } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import { expertApplicationSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Allow suspended/banned users to view their own applications (PDPA § 30 access right)
    const user = await requireAuthUser({ allowSuspended: true });

    const admin = createAdminSupabaseClient();
    const [appsRes, categoriesRes] = await Promise.all([
      admin
        .from("expert_applications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      admin.from("categories").select("id, slug, name_th"),
    ]);

    if (appsRes.error) {
      return jsonError("ไม่สามารถโหลดคำขอรับรองของคุณได้", 500, "DB_ERROR");
    }

    const catMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (c) => [c.id, c],
      ),
    );

    const applications = (appsRes.data ?? []).map((app) => ({
      ...app,
      category: catMap.get(app.category_id as string) ?? undefined,
    }));

    return jsonOk({ applications });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/experts/applications GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดคำขอรับรอง", 500, "INTERNAL_ERROR");
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("expert-apply", user.id, 5, 60_000 * 60);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { settings } = await getSiteSettings();
    if (!settings.allow_expert_applications && !user.isAdmin) {
      return jsonError(
        "ขณะนี้ปิดรับคำขอรับรองผู้เชี่ยวชาญชั่วคราว",
        403,
        "FEATURE_DISABLED",
      );
    }

    const body = await readBoundedJson(req, 32_768);
    const parsed = expertApplicationSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const payload = parsed.data;
    const uniqueEvidencePaths = Array.from(new Set(payload.evidence_paths));
    for (const path of uniqueEvidencePaths) {
      if (!isOwnedStoragePath(path, user.id, ["png", "jpg", "webp", "pdf"])) {
        return jsonError(
          "ที่อยู่ไฟล์หลักฐานไม่ถูกต้องหรือไม่ได้อัปโหลดโดยบัญชีของคุณ",
          403,
          "INVALID_EVIDENCE_PATH",
        );
      }
    }

    const admin = createAdminSupabaseClient();

    const { data: category } = await admin
      .from("categories")
      .select("id, is_active")
      .eq("id", payload.category_id)
      .maybeSingle();

    if (!category || !category.is_active) {
      return jsonError("ไม่พบหมวดหมู่ที่เลือกหรือหมวดหมู่ถูกปิดใช้งาน", 400, "INVALID_CATEGORY");
    }

    const { data: activeDomain, error: domainCheckError } = await admin
      .from("expert_domains")
      .select("category_id")
      .eq("user_id", user.id)
      .eq("category_id", payload.category_id)
      .eq("is_active", true)
      .maybeSingle();

    if (domainCheckError) {
      return jsonError("ไม่สามารถตรวจสอบสถานะผู้เชี่ยวชาญปัจจุบันได้", 500, "DB_ERROR");
    }

    if (activeDomain) {
      return jsonError(
        "คุณได้รับการรับรองเป็นผู้เชี่ยวชาญในหมวดหมู่นี้อยู่แล้ว",
        409,
        "ALREADY_VERIFIED_EXPERT",
      );
    }

    const { data: existingPending } = await admin
      .from("expert_applications")
      .select("id")
      .eq("user_id", user.id)
      .eq("category_id", payload.category_id)
      .eq("status", "pending")
      .maybeSingle();

    if (existingPending) {
      return jsonError(
        "คุณมีคำขอที่รอตรวจสอบในหมวดหมู่นี้อยู่แล้ว",
        409,
        "DUPLICATE_PENDING_APPLICATION",
      );
    }

    const { data: application, error } = await admin
      .from("expert_applications")
      .insert({
        user_id: user.id,
        category_id: payload.category_id,
        headline: payload.headline,
        credentials_summary: payload.credentials_summary,
        portfolio_url: payload.portfolio_url ? sanitizeHttpUrl(payload.portfolio_url) : null,
        evidence_paths: uniqueEvidencePaths,
        status: "pending",
      })
      .select("*")
      .single();

    if (error || !application) {
      return jsonError("ไม่สามารถส่งคำขอรับรองผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    return jsonOk({ application }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/experts/applications POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการส่งคำขอรับรองผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}
