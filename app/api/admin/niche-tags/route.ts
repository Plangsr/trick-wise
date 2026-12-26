import { z } from "zod";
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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createNicheTagSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, "รหัสย่อ (slug) ต้องมีอย่างน้อย 2 ตัวอักษร")
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข และขีดกลาง (-)"),
  label_th: z.string().trim().min(1, "กรุณาระบุชื่อแท็กภาษาไทย").max(60),
  description: z.string().trim().max(300).optional().default(""),
  sort_order: z.number().int().min(0).max(999).optional().default(0),
  is_active: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    await requireStaff();

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("niche_tags")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("label_th", { ascending: true });

    if (error) {
      return jsonError("ไม่สามารถโหลดรายการแท็กกลุ่มเฉพาะได้", 500, "DB_ERROR");
    }

    return jsonOk({ nicheTags: data ?? [] });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/niche-tags GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดแท็กกลุ่มเฉพาะ", 500, "INTERNAL_ERROR");
  }
}

export async function POST(req: Request) {
  try {
    // Strictly Admin ONLY for mutations
    const actor = await requireAdmin();

    const rl = checkRateLimit("admin-niche-tag-mutate", actor.id, 30, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = createNicheTagSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const admin = createAdminSupabaseClient();
    const { data: nicheTag, error } = await admin
      .from("niche_tags")
      .insert(parsed.data)
      .select("*")
      .single();

    if (error) {
      if (isPgUniqueViolation(error)) {
        return jsonError("รหัสย่อ (slug) แท็กนี้ถูกใช้งานแล้ว", 409, "DUPLICATE_SLUG");
      }
      return jsonError("ไม่สามารถสร้างแท็กกลุ่มเฉพาะได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      "niche_tag_create",
      "niche_tag",
      nicheTag.id as string,
      { slug: nicheTag.slug },
    );

    return jsonOk({ nicheTag }, 201);
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/niche-tags POST] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการสร้างแท็กกลุ่มเฉพาะ", 500, "INTERNAL_ERROR");
  }
}
