import { z } from "zod";
import { authErrorToResponse, requireAdmin, writeAuditLog } from "@/lib/auth";
import {
  formatZodError,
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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const updateNicheTagSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
    label_th: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().max(300).optional(),
    sort_order: z.number().int().min(0).max(999).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "ต้องระบุข้อมูลอย่างน้อย 1 รายการสำหรับแก้ไขแท็ก",
  });

export async function PATCH(req: Request, context: RouteContext) {
  try {
    // Strictly Admin ONLY
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-niche-tag-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const tagId = parseUuidParam(rawId);
    if (!tagId) {
      return jsonError("รหัสแท็กไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = updateNicheTagSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("niche_tags")
      .select("id, slug")
      .eq("id", tagId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบแท็กที่ระบุ", 404, "NOT_FOUND");
    }

    const { data: nicheTag, error } = await admin
      .from("niche_tags")
      .update(parsed.data)
      .eq("id", tagId)
      .select("*")
      .single();

    if (error) {
      if (isPgUniqueViolation(error)) {
        return jsonError("รหัสย่อ (slug) แท็กนี้ถูกใช้งานแล้ว", 409, "DUPLICATE_SLUG");
      }
      return jsonError("ไม่สามารถแก้ไขแท็กกลุ่มเฉพาะได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "niche_tag_update",
      "niche_tag",
      tagId,
      { slug: nicheTag.slug, fields: Object.keys(parsed.data) },
    );

    return jsonOk({ nicheTag });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/niche-tags/[id] PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการแก้ไขแท็กกลุ่มเฉพาะ", 500, "INTERNAL_ERROR");
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Strictly Admin ONLY
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-niche-tag-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const tagId = parseUuidParam(rawId);
    if (!tagId) {
      return jsonError("รหัสแท็กไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("niche_tags")
      .select("id, slug")
      .eq("id", tagId)
      .maybeSingle();

    if (!existing) {
      return jsonError("ไม่พบแท็กที่ระบุ", 404, "NOT_FOUND");
    }

    const { error } = await admin.from("niche_tags").delete().eq("id", tagId);
    if (error) {
      return jsonError("ไม่สามารถลบแท็กกลุ่มเฉพาะได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "niche_tag_delete",
      "niche_tag",
      tagId,
      { slug: existing.slug },
    );

    return jsonOk({ deleted: true, id: tagId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/niche-tags/[id] DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบแท็กกลุ่มเฉพาะ", 500, "INTERNAL_ERROR");
  }
}
