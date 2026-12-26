import { authErrorToResponse, requireAdmin, writeAuditLog } from "@/lib/auth";
import {
  formatZodError,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  parseUuidParam,
  readBoundedJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { adminCategorySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const updateCategorySchema = adminCategorySchema
  .partial()
  .refine((val) => Object.keys(val).length > 0, {
    message: "ต้องระบุข้อมูลอย่างน้อย 1 รายการสำหรับแก้ไขหมวดหมู่",
  });

export async function PATCH(req: Request, context: RouteContext) {
  try {
    // Strictly Admin ONLY
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-category-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const categoryId = parseUuidParam(rawId);
    if (!categoryId) {
      return jsonError("รหัสหมวดหมู่ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = updateCategorySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("categories")
      .select("id, slug")
      .eq("id", categoryId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบหมวดหมู่ที่ระบุ", 404, "NOT_FOUND");
    }

    const { data: category, error } = await admin
      .from("categories")
      .update(parsed.data)
      .eq("id", categoryId)
      .select("*")
      .single();

    if (error) {
      if (isPgUniqueViolation(error)) {
        return jsonError("รหัสย่อ (slug) หมวดหมู่นี้ถูกใช้งานแล้ว", 409, "DUPLICATE_SLUG");
      }
      return jsonError("ไม่สามารถแก้ไขหมวดหมู่ได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "category_update",
      "category",
      categoryId,
      { slug: category.slug, fields: Object.keys(parsed.data) },
    );

    return jsonOk({ category });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/categories/[id] PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการแก้ไขหมวดหมู่", 500, "INTERNAL_ERROR");
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Strictly Admin ONLY
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-category-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const categoryId = parseUuidParam(rawId);
    if (!categoryId) {
      return jsonError("รหัสหมวดหมู่ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("categories")
      .select("id, slug")
      .eq("id", categoryId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบหมวดหมู่ที่ระบุ", 404, "NOT_FOUND");
    }

    const { error } = await admin.from("categories").delete().eq("id", categoryId);
    if (error) {
      if (isPgForeignKeyViolation(error)) {
        return jsonError(
          "ไม่สามารถลบหมวดหมู่นี้ได้เนื่องจากยังมีหัวข้อ โพสต์ หรือคำขอที่อ้างอิงอยู่ (แนะนำให้ปิดใช้งานแทน)",
          409,
          "CATEGORY_IN_USE",
        );
      }
      return jsonError("ไม่สามารถลบหมวดหมู่ได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "category_delete",
      "category",
      categoryId,
      { slug: existing.slug },
    );

    return jsonOk({ deleted: true, id: categoryId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/categories/[id] DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบหมวดหมู่", 500, "INTERNAL_ERROR");
  }
}
