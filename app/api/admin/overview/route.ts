import { authErrorToResponse, requireStaff } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireStaff();
    const admin = createAdminSupabaseClient();

    const [
      openReportsRes,
      pendingTopicsRes,
      publishedPostsRes,
      hiddenPostsRes,
      totalUsersRes,
      recentReportsRes,
      pendingTopicsListRes,
      pendingExpertsRes,
    ] = await Promise.all([
      admin.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
      admin.from("topics").select("id", { count: "exact", head: true }).eq("status", "pending"),
      admin.from("posts").select("id", { count: "exact", head: true }).eq("status", "published"),
      admin.from("posts").select("id", { count: "exact", head: true }).eq("status", "hidden"),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin
        .from("reports")
        .select("id, target_type, target_id, reason, status, created_at")
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(5),
      admin
        .from("topics")
        .select("id, category_id, slug, title_th, status, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(5),
      // Strictly omit pendingExperts query/count for sub_admin
      actor.role === "admin"
        ? admin
            .from("expert_applications")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending")
        : Promise.resolve({ count: null }),
    ]);

    return jsonOk({
      role: actor.role,
      counts: {
        openReports: openReportsRes.count ?? 0,
        pendingTopics: pendingTopicsRes.count ?? 0,
        publishedPosts: publishedPostsRes.count ?? 0,
        hiddenPosts: hiddenPostsRes.count ?? 0,
        totalUsers: totalUsersRes.count ?? 0,
        pendingExperts: actor.role === "admin" ? pendingExpertsRes.count ?? 0 : null,
      },
      recentReports: recentReportsRes.data ?? [],
      pendingTopics: pendingTopicsListRes.data ?? [],
    });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/admin/overview GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถโหลดภาพรวมผู้ดูแลระบบได้", 500, "INTERNAL_ERROR");
  }
}
