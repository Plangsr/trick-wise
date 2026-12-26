import {
  authErrorToResponse,
  isUserSuspendedOrBanned,
  requireStaff,
  writeAuditLog,
} from "@/lib/auth";
import {
  formatZodError,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  parseUuidParam,
  readBoundedJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { adminUserActionSchema } from "@/lib/validation";
import type { PublicProfile } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_FIELDS =
  "id, display_name, avatar_url, bio, role, is_banned, suspended_until, suspend_reason, created_at, updated_at" as const;

export async function GET(req: Request) {
  try {
    await requireStaff();

    const url = new URL(req.url);
    const rawQ = url.searchParams.get("q")?.trim().slice(0, 80) ?? "";
    const safeQ = rawQ.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const exactUuid = parseUuidParam(rawQ);

    const admin = createAdminSupabaseClient();
    let profilesQuery = admin
      .from("profiles")
      .select(PROFILE_FIELDS)
      .order("created_at", { ascending: false })
      .limit(200);

    if (exactUuid) {
      profilesQuery = profilesQuery.eq("id", exactUuid);
    } else if (safeQ.length > 0) {
      profilesQuery = profilesQuery.ilike("display_name", `%${safeQ}%`);
    }

    const [profilesRes, domainsRes, categoriesRes] = await Promise.all([
      profilesQuery,
      admin
        .from("expert_domains")
        .select("user_id, category_id, granted_at")
        .eq("is_active", true),
      admin.from("categories").select("id, slug, name_th"),
    ]);

    if (profilesRes.error) {
      return jsonError("ไม่สามารถโหลดรายชื่อสมาชิกได้", 500, "DB_ERROR");
    }

    const categoryMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (cat) => [cat.id, cat],
      ),
    );

    const domainsByUser = new Map<
      string,
      Array<{ category_id: string; slug: string; name_th: string; granted_at: string }>
    >();
    for (const row of (domainsRes.data ?? []) as Array<{
      user_id: string;
      category_id: string;
      granted_at: string;
    }>) {
      const cat = categoryMap.get(row.category_id);
      if (!cat) continue;
      const list = domainsByUser.get(row.user_id) ?? [];
      list.push({
        category_id: row.category_id,
        slug: cat.slug,
        name_th: cat.name_th,
        granted_at: row.granted_at,
      });
      domainsByUser.set(row.user_id, list);
    }

    const users = ((profilesRes.data ?? []) as PublicProfile[]).map((profile) => ({
      ...profile,
      expert_domains: domainsByUser.get(profile.id) ?? [],
    }));

    return jsonOk({ users });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/users GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดรายชื่อสมาชิก", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireStaff();

    const rl = checkRateLimit("admin-user-action", actor.id, 40, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const body = await readBoundedJson(req, 16_384);
    const parsed = adminUserActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const { user_id, action, role, suspend_hours, suspend_reason, category_id } = parsed.data;

    // Self-protection: prevent self-ban, self-suspend, or self-demotion
    if (user_id === actor.id) {
      return jsonError(
        "ไม่สามารถระงับสิทธิ์หรือเปลี่ยนบทบาทของบัญชีตนเองได้",
        400,
        "CANNOT_MODIFY_SELF",
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: targetProfile } = await admin
      .from("profiles")
      .select(PROFILE_FIELDS)
      .eq("id", user_id)
      .maybeSingle();

    if (!targetProfile) {
      return jsonError("ไม่พบบัญชีสมาชิกที่ระบุ", 404, "NOT_FOUND");
    }

    const target = targetProfile as PublicProfile;

    // STRICT RBAC for sub_admin (OWASP #1 Broken Access Control prevention)
    if (actor.role === "sub_admin") {
      if (action === "set_role" || action === "revoke_expert_domain") {
        return jsonError(
          "ผู้ดูแลรอง (Sub-Admin) ไม่มีสิทธิ์เปลี่ยนบทบาทหรือเพิกถอนสิทธิ์ผู้เชี่ยวชาญ",
          403,
          "FORBIDDEN",
        );
      }
      if (target.role !== "user") {
        return jsonError(
          "ผู้ดูแลรอง (Sub-Admin) สามารถจัดการได้เฉพาะบัญชีสมาชิกทั่วไปเท่านั้น",
          403,
          "FORBIDDEN",
        );
      }
    }

    if (action === "revoke_expert_domain") {
      if (!category_id) {
        return jsonError("กรุณาระบุหมวดหมู่ที่ต้องการเพิกถอนสิทธิ์", 400, "VALIDATION_ERROR");
      }

      const nowIso = new Date().toISOString();

      const { error } = await admin
        .from("expert_domains")
        .update({ is_active: false, revoked_at: nowIso })
        .eq("user_id", user_id)
        .eq("category_id", category_id);

      if (error) {
        return jsonError("ไม่สามารถเพิกถอนสิทธิ์ผู้เชี่ยวชาญได้", 500, "DB_ERROR");
      }

      const { error: appSyncError } = await admin
        .from("expert_applications")
        .update({
          status: "revoked",
          reviewed_by: actor.id,
          reviewed_at: nowIso,
        })
        .eq("user_id", target.id)
        .eq("category_id", category_id)
        .eq("status", "approved");

      if (appSyncError) {
        return jsonError("ไม่สามารถซิงก์สถานะคำขอผู้เชี่ยวชาญได้", 500, "DB_ERROR");
      }

      await writeAuditLog(
        { id: actor.id, role: actor.role },
        "revoke_expert_domain",
        "expert_domain",
        `${user_id}:${category_id}`,
        { target_user_id: user_id, category_id },
      );

      return jsonOk({ user: target, revokedCategoryId: category_id });
    }

    if (action === "ban" || action === "suspend") {
      if (target.role === "admin" && !isUserSuspendedOrBanned(target)) {
        const { data: adminRows, error: countError } = await admin
          .from("profiles")
          .select("id, is_banned, suspended_until")
          .eq("role", "admin");
        if (countError || !adminRows) {
          return jsonError(
            "ไม่สามารถตรวจสอบจำนวนผู้ดูแลระบบหลักที่ยังใช้งานได้",
            500,
            "DB_ERROR",
          );
        }
        const activeAdminCount = (
          adminRows as Array<Pick<PublicProfile, "id" | "is_banned" | "suspended_until">>
        ).filter((row) => !isUserSuspendedOrBanned(row)).length;
        if (activeAdminCount <= 1) {
          return jsonError(
            "ไม่สามารถแบนหรือระงับสิทธิ์ผู้ดูแลระบบหลักที่ยังใช้งานอยู่คนสุดท้ายได้",
            409,
            "LAST_ADMIN_PROTECTED",
          );
        }
      }
    }

    const updates: Record<string, unknown> = {};
    if (action === "ban") {
      updates.is_banned = true;
      updates.suspend_reason = suspend_reason ?? null;
    } else if (action === "unban") {
      updates.is_banned = false;
      updates.suspended_until = null;
      updates.suspend_reason = null;
    } else if (action === "suspend") {
      const hours = suspend_hours ?? 24;
      updates.suspended_until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      updates.suspend_reason = suspend_reason ?? null;
    } else if (action === "set_role") {
      if (!role) {
        return jsonError("กรุณาระบุบทบาทที่ต้องการกำหนด", 400, "VALIDATION_ERROR");
      }
      if (target.role === "admin" && role !== "admin") {
        const { count: adminCount } = await admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin");
        if ((adminCount ?? 0) <= 1) {
          return jsonError(
            "ไม่สามารถลดสิทธิ์ผู้ดูแลระบบหลักคนสุดท้ายของระบบได้",
            400,
            "LAST_ADMIN_PROTECTED",
          );
        }
      }
      updates.role = role;
    }

    const { data: updated, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", user_id)
      .select(PROFILE_FIELDS)
      .single();

    if (error || !updated) {
      return jsonError("ไม่สามารถอัปเดตสถานะสมาชิกได้", 500, "DB_ERROR");
    }

    await writeAuditLog(
      { id: actor.id, role: actor.role },
      `user_${action}`,
      "profile",
      user_id,
      {
        previous_role: target.role,
        next_role: (updated as PublicProfile).role,
        suspend_hours: action === "suspend" ? suspend_hours : undefined,
      },
    );

    return jsonOk({ user: updated });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/admin/users PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการจัดการสมาชิก", 500, "INTERNAL_ERROR");
  }
}
