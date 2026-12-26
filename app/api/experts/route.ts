import { jsonError, jsonOk } from "@/lib/http";
import { isServiceRoleConfigured } from "@/lib/supabase/env";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import type { Category, PublicProfile } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PublicExpertItem {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: PublicProfile["role"];
  categories: Array<Pick<Category, "id" | "slug" | "name_th"> & { headline: string | null }>;
}

export async function GET() {
  try {
    if (!isServiceRoleConfigured()) {
      return jsonOk({ experts: [], demoMode: true });
    }

    const admin = createAdminSupabaseClient();

    const [domainsRes, categoriesRes, approvedAppsRes] = await Promise.all([
      admin
        .from("expert_domains")
        .select("user_id, category_id, granted_at")
        .eq("is_active", true),
      admin.from("categories").select("id, slug, name_th").eq("is_active", true),
      admin
        .from("expert_applications")
        .select("user_id, category_id, headline")
        .eq("status", "approved"),
    ]);

    if (domainsRes.error) {
      return jsonError("ไม่สามารถโหลดรายชื่อผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    const domains = (domainsRes.data ?? []) as Array<{
      user_id: string;
      category_id: string;
      granted_at: string;
    }>;

    if (domains.length === 0) {
      return jsonOk({ experts: [], demoMode: false });
    }

    const categoriesById = new Map<string, Pick<Category, "id" | "slug" | "name_th">>(
      ((categoriesRes.data ?? []) as Array<Pick<Category, "id" | "slug" | "name_th">>).map(
        (cat) => [cat.id, cat],
      ),
    );

    const headlineByKey = new Map<string, string>();
    for (const app of (approvedAppsRes.data ?? []) as Array<{
      user_id: string;
      category_id: string;
      headline: string;
    }>) {
      headlineByKey.set(`${app.user_id}:${app.category_id}`, app.headline);
    }

    const userIds = Array.from(new Set(domains.map((d) => d.user_id)));

    // Strictly select public non-PII fields ONLY (NO email, NO evidence_paths, NO suspend_reason)
    const { data: profiles, error: profError } = await admin
      .from("profiles")
      .select("id, display_name, avatar_url, bio, role, is_banned")
      .in("id", userIds);

    if (profError) {
      return jsonError("ไม่สามารถโหลดข้อมูลผู้เชี่ยวชาญได้", 500, "DB_ERROR");
    }

    const expertsByUser = new Map<string, PublicExpertItem>();
    for (const prof of (profiles ?? []) as Array<{
      id: string;
      display_name: string;
      avatar_url: string | null;
      bio: string;
      role: PublicProfile["role"];
      is_banned: boolean;
    }>) {
      if (prof.is_banned) continue;
      expertsByUser.set(prof.id, {
        user_id: prof.id,
        display_name: prof.display_name,
        avatar_url: prof.avatar_url ? sanitizeHttpUrl(prof.avatar_url) : null,
        bio: prof.bio,
        role: prof.role,
        categories: [],
      });
    }

    for (const domain of domains) {
      const expert = expertsByUser.get(domain.user_id);
      const category = categoriesById.get(domain.category_id);
      if (!expert || !category) continue;
      expert.categories.push({
        id: category.id,
        slug: category.slug,
        name_th: category.name_th,
        headline: headlineByKey.get(`${domain.user_id}:${domain.category_id}`) ?? null,
      });
    }

    const experts = Array.from(expertsByUser.values()).filter(
      (expert) => expert.categories.length > 0,
    );

    return jsonOk({ experts, demoMode: false });
  } catch (error) {
    console.error("[api/experts GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการโหลดรายชื่อผู้เชี่ยวชาญ", 500, "INTERNAL_ERROR");
  }
}
