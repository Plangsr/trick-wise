import { z } from "zod";
import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import { STORAGE_BUCKETS } from "@/lib/constants";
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
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateProfileSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(1, "กรุณาระบุชื่อแสดงผล")
      .max(80, "ชื่อแสดงผลต้องไม่เกิน 80 ตัวอักษร")
      .optional(),
    bio: z.string().trim().max(500, "แนะนำตัวต้องไม่เกิน 500 ตัวอักษร").optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "ต้องระบุข้อมูลอย่างน้อย 1 รายการเพื่อแก้ไขโปรไฟล์",
  });

export async function GET() {
  try {
    // Allow suspended/banned users to read their own profile data (PDPA § 30 access right)
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("profile-read", user.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("profiles")
      .select("id, display_name, bio, avatar_url, role, is_banned, suspended_until")
      .eq("id", user.id)
      .maybeSingle();

    if (error || !data) {
      return jsonError("ไม่สามารถโหลดข้อมูลโปรไฟล์ได้", 500, "DB_ERROR");
    }

    return jsonOk({
      id: data.id,
      display_name: data.display_name,
      bio: data.bio ?? "",
      avatar_url: data.avatar_url ?? null,
      role: data.role,
      is_banned: Boolean(data.is_banned),
      suspended_until: data.suspended_until ?? null,
      expertCategoryIds: user.expertCategoryIds,
    });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/profile GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดโปรไฟล์", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("profile-update", user.id, 15, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const updates: { display_name?: string; bio?: string } = {};
    if (parsed.data.display_name !== undefined) {
      updates.display_name = parsed.data.display_name;
    }
    if (parsed.data.bio !== undefined) {
      updates.bio = parsed.data.bio;
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select(
        "id, display_name, avatar_url, bio, role, is_banned, suspended_until, suspend_reason, created_at, updated_at",
      )
      .single();

    if (error || !data) {
      return jsonError("ไม่สามารถบันทึกโปรไฟล์ได้", 500, "DB_ERROR");
    }

    return jsonOk({ profile: data });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/profile PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการอัปเดตโปรไฟล์", 500, "INTERNAL_ERROR");
  }
}

export async function DELETE() {
  try {
    // Allow suspended/banned users to erase their own account & personal data (PDPA § 33)
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("profile-delete", user.id, 3, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const admin = createAdminSupabaseClient();

    // 1. Collect all private expert-evidence storage paths owned by this user
    const pathsToDelete = new Set<string>();
    const { data: apps, error: appsError } = await admin
      .from("expert_applications")
      .select("evidence_paths")
      .eq("user_id", user.id);

    if (appsError) {
      console.error("[api/profile DELETE] expert_applications lookup error:", appsError.message);
      return jsonError(
        "ไม่สามารถตรวจสอบรายการไฟล์หลักฐานส่วนตัวได้ จึงยังไม่ลบบัญชี",
        500,
        "EVIDENCE_LOOKUP_FAILED",
      );
    }

    for (const row of (apps ?? []) as Array<{ evidence_paths: string[] | null }>) {
      for (const path of row.evidence_paths ?? []) {
        if (isOwnedStoragePath(path, user.id, ["png", "jpg", "webp", "pdf"])) {
          pathsToDelete.add(path);
        }
      }
    }

    // Paginate storage listing in chunks of 100 until fewer than 100 items returned
    const PAGE_SIZE = 100;
    const MAX_PAGES = 100;
    let offset = 0;
    let page = 0;
    while (true) {
      if (page >= MAX_PAGES) {
        console.error("[api/profile DELETE] evidence list exceeded max pagination depth");
        return jsonError(
          "จำนวนไฟล์หลักฐานเกินขีดจำกัดการลบอัตโนมัติ กรุณาติดต่อผู้ดูแลระบบ",
          500,
          "EVIDENCE_LIST_LIMIT_EXCEEDED",
        );
      }
      const { data: storedFiles, error: listError } = await admin.storage
        .from(STORAGE_BUCKETS.EXPERT_EVIDENCE)
        .list(user.id, { limit: PAGE_SIZE, offset });

      if (listError) {
        console.error("[api/profile DELETE] evidence list error:", listError.message);
        return jsonError(
          "ไม่สามารถตรวจสอบรายการไฟล์หลักฐานส่วนตัวได้ จึงยังไม่ลบบัญชี",
          500,
          "EVIDENCE_LIST_FAILED",
        );
      }

      const batch = storedFiles ?? [];
      for (const file of batch) {
        const candidate = `${user.id}/${file.name}`;
        if (isOwnedStoragePath(candidate, user.id)) {
          pathsToDelete.add(candidate);
        }
      }

      if (batch.length < PAGE_SIZE) {
        break;
      }
      offset += PAGE_SIZE;
      page += 1;
    }

    // Remove in batches of 100; abort with 500 BEFORE deleting the auth user if any batch fails
    const allPaths = Array.from(pathsToDelete);
    for (let i = 0; i < allPaths.length; i += PAGE_SIZE) {
      const batch = allPaths.slice(i, i + PAGE_SIZE);
      const { error: storageError } = await admin.storage
        .from(STORAGE_BUCKETS.EXPERT_EVIDENCE)
        .remove(batch);
      if (storageError) {
        console.error("[api/profile DELETE] evidence cleanup error:", storageError.message);
        return jsonError(
          "ไม่สามารถลบไฟล์หลักฐานส่วนตัวได้ครบถ้วน จึงยังไม่ลบบัญชี",
          500,
          "EVIDENCE_CLEANUP_FAILED",
        );
      }
    }

    // 2. Delete Supabase Auth user (cascades profile, reviews, applications, expert_domains, expert_notes)
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      console.error("[api/profile DELETE] auth delete error:", deleteError.message);
      return jsonError("ไม่สามารถลบบัญชีผู้ใช้ได้ในขณะนี้", 500, "DELETE_USER_FAILED");
    }

    // 3. Best-effort session cookie sign-out
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }

    return jsonOk({ deleted: true });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/profile DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบบัญชีผู้ใช้", 500, "INTERNAL_ERROR");
  }
}
