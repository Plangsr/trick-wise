import {
  authErrorToResponse,
  requireAdmin,
  requireStaff,
  writeAuditLog,
} from "@/lib/auth";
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
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { adminCategorySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireStaff();

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name_th", { ascending: true });

    if (error) {
      return jsonError("ไม่สามารถโหลดรายการหมวดหมู่ได้", 500, "DB_ERROR");
    }

    return jsonOk({ categories: data ?? [] });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/categories GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดหมวดหมู่", 500, "INTERNAL_ERROR");
  }
}

export async function POST(req: Request) {
  try {
    // Strictly Admin ONLY for mutations
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-category-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminCategorySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: category, error } = await admin
      .from("categories")
      .insert(parsed.data)
      .select("*")
      .single();

    if (error) {
      if (isPgUniqueViolation(error)) {
        return jsonError("รหัสย่อ (slug) หมวดหมู่นี้ถูกใช้งานแล้ว", 409, "DUPLICATE_SLUG");
      }
      return jsonError("ไม่สามารถสร้างหมวดหมู่ได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "category_create",
      "category",
      category.id as string,
      { slug: category.slug },
    );

    return jsonOk({ category }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/categories POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการสร้างหมวดหมู่", 500, "INTERNAL_ERROR");
  }
}
