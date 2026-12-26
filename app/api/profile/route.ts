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
import { getPublicSupabaseUrl } from "@/lib/supabase/env";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import { updateProfileSchema } from "@/lib/validation";
import type {
  CommentStatus,
  ExpertApplication,
  ExpertApplicationStatus,
  ExpertNoteType,
  PostStatus,
  ProfileCommentSummary,
  ProfileDashboardData,
  ProfileExpertNoteSummary,
  ProfilePostSummary,
  ProfileReviewSummary,
  Topic,
  UserRole,
} from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_SELECT_FIELDS =
  "id, display_name, bio, avatar_url, role, is_banned, suspended_until, suspend_reason, created_at, updated_at" as const;

const DASHBOARD_ITEM_LIMIT = 30;

export async function GET() {
  try {
    // Allow suspended/banned users to read their own profile data (PDPA § 30 access right)
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("profile-read", user.id, 60, 60_000);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const admin = createAdminSupabaseClient();

    const [
      profileRes,
      postsRes,
      reviewsRes,
      commentsRes,
      notesRes,
      topicsRes,
      appsRes,
      categoriesRes,
    ] = await Promise.all([
      admin
        .from("profiles")
        .select(PROFILE_SELECT_FIELDS)
        .eq("id", user.id)
        .maybeSingle(),
      admin
        .from("posts")
        .select(
          "id, topic_id, category_id, title, summary, status, moderation_note, created_at, updated_at",
          { count: "exact" },
        )
        .eq("author_id", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin
        .from("reviews")
        .select(
          "id, post_id, practicality_score, ease_score, tried_and_worked, comment, created_at, updated_at",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin
        .from("comments")
        .select("id, post_id, body, status, created_at", { count: "exact" })
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin
        .from("expert_notes")
        .select("id, post_id, note_type, body, created_at", { count: "exact" })
        .eq("expert_id", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin
        .from("topics")
        .select(
          "id, category_id, slug, title_th, description, status, merged_into_id, proposed_by, created_at, updated_at",
          { count: "exact" },
        )
        .eq("proposed_by", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin
        .from("expert_applications")
        .select(
          "id, user_id, category_id, headline, credentials_summary, portfolio_url, evidence_paths, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_ITEM_LIMIT),
      admin.from("categories").select("id, slug, name_th"),
    ]);

    if (profileRes.error || !profileRes.data) {
      return jsonError("ไม่สามารถโหลดข้อมูลโปรไฟล์ได้", 500, "DB_ERROR");
    }

    const rawPosts = (postsRes.data ?? []) as Array<{
      id: string;
      topic_id: string;
      category_id: string;
      title: string;
      summary: string;
      status: PostStatus;
      moderation_note: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const rawReviews = (reviewsRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      practicality_score: number;
      ease_score: number;
      tried_and_worked: boolean;
      comment: string;
      created_at: string;
      updated_at: string;
    }>;

    const rawComments = (commentsRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      body: string;
      status: CommentStatus;
      created_at: string;
    }>;

    const rawNotes = (notesRes.data ?? []) as Array<{
      id: string;
      post_id: string;
      note_type: ExpertNoteType;
      body: string;
      created_at: string;
    }>;

    const rawTopics = (topicsRes.data ?? []) as Topic[];

    const rawApps = (appsRes.data ?? []) as Array<{
      id: string;
      user_id: string;
      category_id: string;
      headline: string;
      credentials_summary: string;
      portfolio_url: string | null;
      evidence_paths: string[] | null;
      status: ExpertApplicationStatus;
      admin_note: string | null;
      reviewed_by: string | null;
      reviewed_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const categoryMap = new Map<string, { id: string; slug: string; name_th: string }>(
      ((categoriesRes.data ?? []) as Array<{ id: string; slug: string; name_th: string }>).map(
        (c) => [c.id, c],
      ),
    );

    const postTitleById = new Map<string, string>();
    for (const p of rawPosts) {
      postTitleById.set(p.id, p.title);
    }

    const topicTitleById = new Map<string, string>();
    for (const t of rawTopics) {
      topicTitleById.set(t.id, t.title_th);
    }

    const missingPostIds = Array.from(
      new Set(
        [
          ...rawReviews.map((r) => r.post_id),
          ...rawComments.map((c) => c.post_id),
          ...rawNotes.map((n) => n.post_id),
        ].filter((id) => Boolean(id) && !postTitleById.has(id)),
      ),
    );

    const missingTopicIds = Array.from(
      new Set(
        rawPosts
          .map((p) => p.topic_id)
          .filter((id) => Boolean(id) && !topicTitleById.has(id)),
      ),
    );

    const [extraPostsRes, extraTopicsRes] = await Promise.all([
      missingPostIds.length > 0
        ? admin.from("posts").select("id, title").in("id", missingPostIds)
        : Promise.resolve({ data: [] as Array<{ id: string; title: string }> }),
      missingTopicIds.length > 0
        ? admin.from("topics").select("id, title_th").in("id", missingTopicIds)
        : Promise.resolve({ data: [] as Array<{ id: string; title_th: string }> }),
    ]);

    for (const row of (extraPostsRes.data ?? []) as Array<{ id: string; title: string }>) {
      postTitleById.set(row.id, row.title);
    }
    for (const row of (extraTopicsRes.data ?? []) as Array<{
      id: string;
      title_th: string;
    }>) {
      topicTitleById.set(row.id, row.title_th);
    }

    const myPosts: ProfilePostSummary[] = rawPosts.map((p) => ({
      id: p.id,
      title: p.title,
      summary: p.summary,
      status: p.status,
      moderation_note: p.moderation_note ?? null,
      categoryName: categoryMap.get(p.category_id)?.name_th ?? "หมวดทั่วไป",
      topicTitle: topicTitleById.get(p.topic_id) ?? "หัวข้อทั่วไป",
      created_at: p.created_at,
      updated_at: p.updated_at,
    }));

    const myReviews: ProfileReviewSummary[] = rawReviews.map((r) => ({
      id: r.id,
      post_id: r.post_id,
      postTitle: postTitleById.get(r.post_id) ?? "โพสต์ทริก",
      practicality_score: r.practicality_score,
      ease_score: r.ease_score,
      tried_and_worked: Boolean(r.tried_and_worked),
      comment: r.comment ?? "",
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));

    const myComments: ProfileCommentSummary[] = rawComments.map((c) => ({
      id: c.id,
      post_id: c.post_id,
      postTitle: postTitleById.get(c.post_id) ?? "โพสต์ทริก",
      body: c.body,
      status: c.status,
      created_at: c.created_at,
    }));

    const myExpertNotes: ProfileExpertNoteSummary[] = rawNotes.map((n) => ({
      id: n.id,
      post_id: n.post_id,
      postTitle: postTitleById.get(n.post_id) ?? "โพสต์ทริก",
      note_type: n.note_type,
      body: n.body,
      created_at: n.created_at,
    }));

    const myApplications: ExpertApplication[] = rawApps.map((app) => ({
      id: app.id,
      user_id: app.user_id,
      category_id: app.category_id,
      headline: app.headline,
      credentials_summary: app.credentials_summary,
      portfolio_url: app.portfolio_url ? sanitizeHttpUrl(app.portfolio_url) : null,
      evidence_paths: Array.isArray(app.evidence_paths)
        ? app.evidence_paths.map((_, idx) => `file-${idx + 1}`)
        : [],
      status: app.status,
      admin_note: app.admin_note ?? null,
      reviewed_by: app.reviewed_by ?? null,
      reviewed_at: app.reviewed_at ?? null,
      created_at: app.created_at,
      updated_at: app.updated_at,
      category: categoryMap.get(app.category_id) ?? undefined,
    }));

    const profileData = profileRes.data;
    const dashboardPayload: ProfileDashboardData = {
      id: profileData.id as string,
      display_name: profileData.display_name as string,
      bio: (profileData.bio as string | null) ?? "",
      avatar_url: profileData.avatar_url
        ? sanitizeHttpUrl(profileData.avatar_url as string)
        : null,
      role: profileData.role as UserRole,
      is_banned: Boolean(profileData.is_banned),
      suspended_until: (profileData.suspended_until as string | null) ?? null,
      suspend_reason: (profileData.suspend_reason as string | null) ?? null,
      created_at: profileData.created_at as string,
      updated_at: profileData.updated_at as string,
      expertCategoryIds: user.expertCategoryIds,
      stats: {
        postsCount: postsRes.count ?? rawPosts.length,
        reviewsCount: reviewsRes.count ?? rawReviews.length,
        commentsCount: commentsRes.count ?? rawComments.length,
        expertNotesCount: notesRes.count ?? rawNotes.length,
        topicsCount: topicsRes.count ?? rawTopics.length,
        applicationsCount: appsRes.count ?? rawApps.length,
      },
      myPosts,
      myReviews,
      myComments,
      myExpertNotes,
      myTopics: rawTopics,
      myApplications,
    };

    return jsonOk(dashboardPayload);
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

    const updates: {
      display_name?: string;
      bio?: string;
      avatar_url?: string | null;
    } = {};

    if (parsed.data.display_name !== undefined) {
      updates.display_name = parsed.data.display_name;
    }
    if (parsed.data.bio !== undefined) {
      updates.bio = parsed.data.bio;
    }

    if (typeof parsed.data.avatar_storage_path === "string") {
      const storagePath = parsed.data.avatar_storage_path;
      if (!isOwnedStoragePath(storagePath, user.id, ["png", "jpg", "webp"])) {
        return jsonError(
          "ที่อยู่รูปโปรไฟล์ไม่ถูกต้องหรือไม่ได้อัปโหลดโดยบัญชีของคุณ",
          403,
          "INVALID_AVATAR_PATH",
        );
      }
      const baseUrl = getPublicSupabaseUrl().replace(/\/+$/, "");
      updates.avatar_url = `${baseUrl}/storage/v1/object/public/${STORAGE_BUCKETS.POST_IMAGES}/${storagePath}`;
    } else if (
      parsed.data.clear_avatar === true ||
      parsed.data.avatar_storage_path === null
    ) {
      updates.avatar_url = null;
    }

    if (Object.keys(updates).length === 0) {
      return jsonError(
        "ต้องมีข้อมูลอย่างน้อย 1 รายการสำหรับแก้ไขโปรไฟล์",
        400,
        "VALIDATION_ERROR",
      );
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select(PROFILE_SELECT_FIELDS)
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
