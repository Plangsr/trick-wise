import type { User } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import {
  isEmailInAdminAllowlist,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import type { AuthenticatedSessionUser, PublicProfile, UserRole } from "@/types/domain";

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, bio, role, is_banned, suspended_until, suspend_reason, created_at, updated_at" as const;

const REDACTED_METADATA_KEYS = new Set([
  "email",
  "password",
  "token",
  "access_token",
  "refresh_token",
  "secret",
  "authorization",
  "cookie",
  "service_role",
  "api_key",
  "phone",
  "national_id",
  "thai_id",
  "id_card",
  "address",
  "evidence_paths",
  "signedurl",
  "signed_url",
  "suspend_reason",
  "ip_address",
]);

export class AuthError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}

export function authErrorToResponse(error: unknown): NextResponse | null {
  if (error instanceof AuthError) {
    return jsonError(error.message, error.status, error.code);
  }
  return null;
}

export function isUserSuspendedOrBanned(
  profile: Pick<PublicProfile, "is_banned" | "suspended_until">,
): boolean {
  if (profile.is_banned) return true;
  if (!profile.suspended_until) return false;
  const untilMs = new Date(profile.suspended_until).getTime();
  return Number.isFinite(untilMs) && untilMs > Date.now();
}

const DEFAULT_DISPLAY_NAME = "สมาชิก TrickWise";

function readMetaString(meta: Record<string, unknown>, key: string): string {
  const val = meta[key];
  return typeof val === "string" ? val.trim() : "";
}

export function deriveSafeDisplayName(user: User): string {
  const meta =
    user.user_metadata && typeof user.user_metadata === "object"
      ? (user.user_metadata as Record<string, unknown>)
      : {};
  const candidate =
    readMetaString(meta, "display_name") ||
    readMetaString(meta, "full_name") ||
    readMetaString(meta, "name") ||
    readMetaString(meta, "preferred_username") ||
    DEFAULT_DISPLAY_NAME;
  return candidate.slice(0, 80).trim() || DEFAULT_DISPLAY_NAME;
}

export function deriveSafeAvatarUrl(user: User): string | null {
  const meta =
    user.user_metadata && typeof user.user_metadata === "object"
      ? (user.user_metadata as Record<string, unknown>)
      : {};
  for (const key of ["avatar_url", "picture"] as const) {
    const raw = readMetaString(meta, key);
    if (!raw) continue;
    const safe = sanitizeHttpUrl(raw);
    const httpsSafe = safe?.startsWith("https://") ? safe.slice(0, 500) : null;
    if (httpsSafe) return httpsSafe;
  }
  return null;
}

function sanitizeAuditMetadata(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return typeof value === "string" ? value.slice(0, 500) : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) => sanitizeAuditMetadata(entry, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_METADATA_KEYS.has(k.toLowerCase())) {
        clean[k] = "[redacted]";
      } else {
        clean[k] = sanitizeAuditMetadata(v, depth + 1);
      }
    }
    return clean;
  }
  return String(value).slice(0, 200);
}

/**
 * Records an action into `admin_audit_logs`.
 * Strips sensitive keys (emails, tokens, secrets) from metadata before persisting.
 */
export async function writeAuditLog(
  actor: { id: string | null; role: UserRole },
  action: string,
  targetType: string,
  targetId: string | null,
  metadata: Record<string, unknown> = {},
  options?: { strict?: boolean },
): Promise<boolean> {
  if (!isServiceRoleConfigured()) return false;

  const admin = createAdminSupabaseClient();
  const safeMetadata = sanitizeAuditMetadata(metadata) as Record<string, unknown>;

  const { error } = await admin.from("admin_audit_logs").insert({
    actor_id: actor.id,
    actor_role: actor.role,
    action: action.slice(0, 120),
    target_type: targetType.slice(0, 80),
    target_id: targetId ? targetId.slice(0, 200) : null,
    metadata: safeMetadata,
  });

  if (error) {
    console.error("[audit-log] failed to write entry:", error.code ?? error.message);
    if (options?.strict ?? true) {
      throw new AuthError(
        500,
        "AUDIT_LOG_FAILED",
        "ไม่สามารถบันทึกประวัติการดำเนินการผู้ดูแลระบบได้",
      );
    }
    return false;
  }

  return true;
}

export async function ensureProfileAndBootstrapAdmin(authUser: User): Promise<PublicProfile> {
  const admin = createAdminSupabaseClient();

  const { data: existing, error: fetchError } = await admin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", authUser.id)
    .maybeSingle();

  if (fetchError) {
    throw new AuthError(500, "PROFILE_LOOKUP_FAILED", "ไม่สามารถโหลดข้อมูลโปรไฟล์ได้");
  }

  let profile = existing as PublicProfile | null;

  if (!profile) {
    const newProfilePayload = {
      id: authUser.id,
      display_name: deriveSafeDisplayName(authUser),
      avatar_url: deriveSafeAvatarUrl(authUser),
      role: "user" as const,
    };

    const { error: insertError } = await admin
      .from("profiles")
      .upsert(newProfilePayload, { onConflict: "id", ignoreDuplicates: true });

    if (insertError) {
      throw new AuthError(500, "PROFILE_CREATE_FAILED", "ไม่สามารถสร้างข้อมูลโปรไฟล์เริ่มต้นได้");
    }

    const { data: created, error: refetchError } = await admin
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", authUser.id)
      .single();

    if (refetchError || !created) {
      throw new AuthError(500, "PROFILE_LOOKUP_FAILED", "ไม่สามารถโหลดข้อมูลโปรไฟล์ได้");
    }

    profile = created as PublicProfile;
  } else {
    const backfillUpdates: { avatar_url?: string; display_name?: string } = {};

    if (!profile.avatar_url) {
      const derivedAvatar = deriveSafeAvatarUrl(authUser);
      if (derivedAvatar) {
        backfillUpdates.avatar_url = derivedAvatar;
      }
    }

    if (profile.display_name === DEFAULT_DISPLAY_NAME) {
      const derivedName = deriveSafeDisplayName(authUser);
      if (derivedName && derivedName !== DEFAULT_DISPLAY_NAME) {
        backfillUpdates.display_name = derivedName;
      }
    }

    if (Object.keys(backfillUpdates).length > 0) {
      const { data: backfilled, error: backfillError } = await admin
        .from("profiles")
        .update(backfillUpdates)
        .eq("id", authUser.id)
        .select(PROFILE_COLUMNS)
        .maybeSingle();

      if (!backfillError && backfilled) {
        profile = backfilled as PublicProfile;
      }
    }
  }

  // Idempotent Admin Bootstrap:
  // ONLY runs when email is verified AND matches server-side ADMIN_EMAILS allowlist.
  const isVerifiedEmail = Boolean(authUser.email_confirmed_at);
  if (
    isVerifiedEmail &&
    authUser.email &&
    isEmailInAdminAllowlist(authUser.email) &&
    profile.role !== "admin"
  ) {
    const { data: promoted, error: promoteError } = await admin
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", authUser.id)
      .neq("role", "admin")
      .select(PROFILE_COLUMNS)
      .maybeSingle();

    if (!promoteError && promoted) {
      profile = promoted as PublicProfile;
      await writeAuditLog(
        { id: authUser.id, role: "admin" },
        "bootstrap_admin_promotion",
        "profile",
        authUser.id,
        { source: "ADMIN_EMAILS" },
        { strict: false },
      );
    }
  }

  return profile;
}

/**
 * Resolves the verified authenticated user using `supabase.auth.getUser()`
 * (never trusts unverified client cookies or `getSession()`).
 * Returns null if unauthenticated or if Supabase is not configured.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedSessionUser | null> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const profile = await ensureProfileAndBootstrapAdmin(user);

  const admin = createAdminSupabaseClient();
  const { data: domainRows } = await admin
    .from("expert_domains")
    .select("category_id")
    .eq("user_id", user.id)
    .eq("is_active", true);

  const expertCategoryIds = Array.isArray(domainRows)
    ? domainRows
        .map((row) => (typeof row.category_id === "string" ? row.category_id : null))
        .filter((id): id is string => id !== null)
    : [];

  return {
    id: profile.id,
    displayName: profile.display_name,
    avatarUrl: profile.avatar_url,
    role: profile.role,
    isAdmin: profile.role === "admin",
    isSubAdmin: profile.role === "sub_admin",
    isBanned: profile.is_banned,
    suspendedUntil: profile.suspended_until,
    expertCategoryIds,
  };
}

export function requireConfiguredSupabase(): void {
  if (!isServiceRoleConfigured()) {
    throw new AuthError(
      503,
      "SUPABASE_NOT_CONFIGURED",
      "ระบบฐานข้อมูลยังไม่ได้ตั้งค่า ขณะนี้ทำงานในโหมดสาธิต UI",
    );
  }
}

export async function requireAuthUser(options?: {
  allowSuspended?: boolean;
}): Promise<AuthenticatedSessionUser> {
  requireConfiguredSupabase();

  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AuthError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบก่อนดำเนินการ");
  }

  if (!options?.allowSuspended) {
    if (user.isBanned) {
      throw new AuthError(403, "USER_BANNED", "บัญชีของคุณถูกระงับการใช้งานถาวร");
    }
    if (
      user.suspendedUntil &&
      isUserSuspendedOrBanned({ is_banned: false, suspended_until: user.suspendedUntil })
    ) {
      throw new AuthError(
        403,
        "USER_SUSPENDED",
        "บัญชีของคุณถูกระงับสิทธิ์ชั่วคราว จึงไม่สามารถดำเนินการนี้ได้",
      );
    }
  }

  return user;
}

export async function requireStaff(): Promise<AuthenticatedSessionUser> {
  const user = await requireAuthUser();
  if (user.role !== "sub_admin" && user.role !== "admin") {
    throw new AuthError(403, "FORBIDDEN", "คุณไม่มีสิทธิ์เข้าถึงส่วนผู้ดูแลระบบ");
  }
  return user;
}

export async function requireAdmin(): Promise<AuthenticatedSessionUser> {
  const user = await requireAuthUser();
  if (user.role !== "admin") {
    throw new AuthError(
      403,
      "FORBIDDEN",
      "เฉพาะผู้ดูแลระบบหลัก (Admin) เท่านั้นที่ดำเนินการนี้ได้",
    );
  }
  return user;
}
