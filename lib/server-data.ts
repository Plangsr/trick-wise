import {
  APP_LIMITS,
  DEFAULT_SITE_SETTINGS,
  STORAGE_BUCKETS,
} from "@/lib/constants";
import {
  DEMO_CATEGORIES,
  DEMO_NICHE_TAGS,
  DEMO_POSTS,
  DEMO_SITE_SETTINGS,
  DEMO_TOPICS,
} from "@/lib/demo-fallback";
import {
  computeGlobalWeightedMean,
  computePostMetrics,
  rankPosts,
} from "@/lib/ranking";
import {
  getPublicSupabaseUrl,
  isServiceRoleConfigured,
} from "@/lib/supabase/env";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { isSafeImageDisplayUrl, sanitizeHttpUrl } from "@/lib/url-safety";
import type {
  AuthenticatedSessionUser,
  Category,
  CommentRecord,
  DemoSeedStats,
  ExpertNote,
  NicheTag,
  NicheTagStat,
  PostImage,
  PostRecord,
  PostReference,
  PostSortMode,
  PublicProfile,
  RankablePost,
  RankedPostItem,
  RankingInputStats,
  ReviewRecord,
  SiteSettings,
  Topic,
} from "@/types/domain";

type SafeAuthor = Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role">;

const SAFE_PROFILE_FIELDS = "id, display_name, avatar_url, role" as const;

const VALID_SORT_MODES = new Set<PostSortMode>([
  "majority",
  "niche",
  "expert",
  "references",
  "newest",
]);

export function parseSortMode(raw: string | null | undefined): PostSortMode {
  if (raw && VALID_SORT_MODES.has(raw as PostSortMode)) {
    return raw as PostSortMode;
  }
  return "majority";
}

/**
 * Resolves a `post-images` storage path or local `/images/...` path into a safe
 * display URL verified by `isSafeImageDisplayUrl`.
 */
export function resolvePostImageUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  const trimmed = storagePath.trim();
  if (!trimmed) return null;
  if (trimmed.includes("..") || trimmed.includes("\\")) return null;

  if (trimmed.startsWith("/")) {
    return isSafeImageDisplayUrl(trimmed) ? trimmed : null;
  }

  const baseUrl = getPublicSupabaseUrl().replace(/\/+$/, "");
  if (!baseUrl) return null;

  const encodedPath = trimmed
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== ".")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  if (!encodedPath) return null;

  const publicUrl = `${baseUrl}/storage/v1/object/public/${STORAGE_BUCKETS.POST_IMAGES}/${encodedPath}`;
  return isSafeImageDisplayUrl(publicUrl) ? publicUrl : null;
}

function normalizeSiteSettings(raw: Partial<SiteSettings> | null | undefined): SiteSettings {
  if (!raw) return DEFAULT_SITE_SETTINGS;
  return {
    id: 1,
    site_name: raw.site_name ?? DEFAULT_SITE_SETTINGS.site_name,
    site_tagline: raw.site_tagline ?? DEFAULT_SITE_SETTINGS.site_tagline,
    announcement_enabled: Boolean(raw.announcement_enabled),
    announcement_text: raw.announcement_text ?? "",
    hero_title: raw.hero_title ?? DEFAULT_SITE_SETTINGS.hero_title,
    hero_subtitle: raw.hero_subtitle ?? DEFAULT_SITE_SETTINGS.hero_subtitle,
    bayesian_m: Number(raw.bayesian_m ?? DEFAULT_SITE_SETTINGS.bayesian_m),
    hidden_gem_min_reviews: Number(
      raw.hidden_gem_min_reviews ?? DEFAULT_SITE_SETTINGS.hidden_gem_min_reviews,
    ),
    hidden_gem_max_reviews: Number(
      raw.hidden_gem_max_reviews ?? DEFAULT_SITE_SETTINGS.hidden_gem_max_reviews,
    ),
    hidden_gem_min_score: Number(
      raw.hidden_gem_min_score ?? DEFAULT_SITE_SETTINGS.hidden_gem_min_score,
    ),
    allow_new_posts: raw.allow_new_posts ?? DEFAULT_SITE_SETTINGS.allow_new_posts,
    allow_expert_applications:
      raw.allow_expert_applications ?? DEFAULT_SITE_SETTINGS.allow_expert_applications,
    allow_comments: raw.allow_comments ?? DEFAULT_SITE_SETTINGS.allow_comments,
    updated_by: raw.updated_by ?? null,
    updated_at: raw.updated_at ?? DEFAULT_SITE_SETTINGS.updated_at,
  };
}

function normalizeDemoSeedStats(raw: unknown): DemoSeedStats | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const reviewCount = Number(obj.reviewCount ?? 0);
  if (!Number.isFinite(reviewCount) || reviewCount < 0) return null;

  const rawNicheStats = Array.isArray(obj.nicheTagStats) ? obj.nicheTagStats : [];
  const nicheTagStats: NicheTagStat[] = rawNicheStats
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => ({
      nicheTagSlug: typeof entry.nicheTagSlug === "string" ? entry.nicheTagSlug : "",
      reviewCount: Math.max(0, Number(entry.reviewCount ?? 0)),
      workedCount: Math.max(0, Number(entry.workedCount ?? 0)),
      avgPracticality: Number(entry.avgPracticality ?? 0),
      avgEase: Number(entry.avgEase ?? 0),
    }))
    .filter((entry) => entry.nicheTagSlug.length > 0);

  return {
    avgPracticality: Number(obj.avgPracticality ?? 0),
    avgEase: Number(obj.avgEase ?? 0),
    reviewCount: Math.floor(reviewCount),
    workedCount: Math.max(0, Math.floor(Number(obj.workedCount ?? 0))),
    expertAvgPracticality:
      obj.expertAvgPracticality === null || obj.expertAvgPracticality === undefined
        ? null
        : Number(obj.expertAvgPracticality),
    expertReviewCount: Math.max(0, Math.floor(Number(obj.expertReviewCount ?? 0))),
    nicheTagStats,
  };
}

function computeStatsFromReviews(
  post: Pick<PostRecord, "category_id" | "is_demo" | "demo_seed_stats">,
  postReviews: ReadonlyArray<{
    user_id: string;
    practicality_score: number;
    ease_score: number;
    tried_and_worked: boolean;
    reviewer_niche_tag_ids: string[];
  }>,
  references: ReadonlyArray<PostReference>,
  expertSet: ReadonlySet<string>,
  nicheTagSlugById: ReadonlyMap<string, string>,
): RankingInputStats {
  const referenceCount = references.length;
  const researchReferenceCount = references.filter((r) => r.ref_type === "research").length;
  const hasResearch = researchReferenceCount > 0;

  if (postReviews.length > 0) {
    let practicalitySum = 0;
    let easeSum = 0;
    let workedCount = 0;
    let expertPracticalitySum = 0;
    let expertReviewCount = 0;

    const nicheAgg = new Map<
      string,
      { reviewCount: number; workedCount: number; pSum: number; eSum: number }
    >();

    for (const review of postReviews) {
      const p = Number(review.practicality_score);
      const e = Number(review.ease_score);
      practicalitySum += p;
      easeSum += e;
      if (review.tried_and_worked) workedCount += 1;

      if (expertSet.has(`${review.user_id}:${post.category_id}`)) {
        expertPracticalitySum += p;
        expertReviewCount += 1;
      }

      const seenSlugs = new Set<string>();
      const tagIds = Array.isArray(review.reviewer_niche_tag_ids)
        ? review.reviewer_niche_tag_ids
        : [];
      for (const tagId of tagIds) {
        const slug = nicheTagSlugById.get(tagId);
        if (!slug || seenSlugs.has(slug)) continue;
        seenSlugs.add(slug);
        const existing = nicheAgg.get(slug) ?? {
          reviewCount: 0,
          workedCount: 0,
          pSum: 0,
          eSum: 0,
        };
        existing.reviewCount += 1;
        if (review.tried_and_worked) existing.workedCount += 1;
        existing.pSum += p;
        existing.eSum += e;
        nicheAgg.set(slug, existing);
      }
    }

    const reviewCount = postReviews.length;
    const nicheTagStats: NicheTagStat[] = Array.from(nicheAgg.entries()).map(
      ([nicheTagSlug, agg]) => ({
        nicheTagSlug,
        reviewCount: agg.reviewCount,
        workedCount: agg.workedCount,
        avgPracticality: agg.pSum / agg.reviewCount,
        avgEase: agg.eSum / agg.reviewCount,
      }),
    );

    return {
      avgPracticality: practicalitySum / reviewCount,
      avgEase: easeSum / reviewCount,
      reviewCount,
      workedCount,
      expertAvgPracticality:
        expertReviewCount > 0 ? expertPracticalitySum / expertReviewCount : null,
      expertReviewCount,
      referenceCount,
      researchReferenceCount,
      hasResearch,
      nicheTagStats,
      isDemo: false,
    };
  }

  const seed = post.is_demo ? normalizeDemoSeedStats(post.demo_seed_stats) : null;
  if (seed) {
    return {
      avgPracticality: seed.avgPracticality,
      avgEase: seed.avgEase,
      reviewCount: seed.reviewCount,
      workedCount: seed.workedCount,
      expertAvgPracticality: seed.expertAvgPracticality,
      expertReviewCount: seed.expertReviewCount,
      referenceCount,
      researchReferenceCount,
      hasResearch,
      nicheTagStats: seed.nicheTagStats,
      isDemo: true,
    };
  }

  return {
    avgPracticality: 0,
    avgEase: 0,
    reviewCount: 0,
    workedCount: 0,
    expertAvgPracticality: null,
    expertReviewCount: 0,
    referenceCount,
    researchReferenceCount,
    hasResearch,
    nicheTagStats: [],
    isDemo: post.is_demo,
  };
}

function sanitizeReferenceRecord(ref: PostReference): PostReference {
  return {
    ...ref,
    url: ref.url ? sanitizeHttpUrl(ref.url) : null,
  };
}

export async function getSiteSettings(): Promise<{
  settings: SiteSettings;
  demoMode: boolean;
}> {
  if (!isServiceRoleConfigured()) {
    return { settings: DEMO_SITE_SETTINGS, demoMode: true };
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load site_settings: ${error.message}`);
  }

  return {
    settings: normalizeSiteSettings(data as Partial<SiteSettings> | null),
    demoMode: false,
  };
}

export async function loadPublishedPostCountsByTopic(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  if (!isServiceRoleConfigured()) {
    for (const post of DEMO_POSTS) {
      if (post.status === "published") {
        counts.set(post.topic_id, (counts.get(post.topic_id) ?? 0) + 1);
      }
    }
    return counts;
  }

  const admin = createAdminSupabaseClient();
  const PAGE_SIZE = 1000;
  const MAX_ROWS = 5000;

  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await admin
      .from("posts")
      .select("topic_id")
      .eq("status", "published")
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to count published posts by topic: ${error.message}`);
    }

    const rows = (data ?? []) as Array<{ topic_id: string | null }>;
    for (const row of rows) {
      if (row.topic_id) {
        counts.set(row.topic_id, (counts.get(row.topic_id) ?? 0) + 1);
      }
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return counts;
}

export async function getCatalogMeta(): Promise<{
  categories: Category[];
  topics: Topic[];
  nicheTags: NicheTag[];
  settings: SiteSettings;
  demoMode: boolean;
}> {
  if (!isServiceRoleConfigured()) {
    const demoCounts = await loadPublishedPostCountsByTopic();
    return {
      categories: DEMO_CATEGORIES,
      topics: DEMO_TOPICS.map((topic) => ({
        ...topic,
        post_count: topic.post_count ?? demoCounts.get(topic.id) ?? 0,
      })),
      nicheTags: DEMO_NICHE_TAGS,
      settings: DEMO_SITE_SETTINGS,
      demoMode: true,
    };
  }

  const admin = createAdminSupabaseClient();
  const [catRes, topicRes, tagRes, settingsRes, topicPostCounts] = await Promise.all([
    admin
      .from("categories")
      .select(
        "id, slug, name_th, name_en, description, icon_name, sort_order, is_active, created_at, updated_at",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name_th", { ascending: true }),
    admin
      .from("topics")
      .select(
        "id, category_id, slug, title_th, description, status, merged_into_id, created_at, updated_at",
      )
      .eq("status", "approved")
      .order("title_th", { ascending: true }),
    admin
      .from("niche_tags")
      .select("id, slug, label_th, description, sort_order, is_active, created_at")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("label_th", { ascending: true }),
    admin
      .from("site_settings")
      .select(
        "id, site_name, site_tagline, announcement_enabled, announcement_text, hero_title, hero_subtitle, bayesian_m, hidden_gem_min_reviews, hidden_gem_max_reviews, hidden_gem_min_score, allow_new_posts, allow_expert_applications, allow_comments, updated_at",
      )
      .eq("id", 1)
      .maybeSingle(),
    loadPublishedPostCountsByTopic(),
  ]);

  if (catRes.error) throw new Error(`Failed to load categories: ${catRes.error.message}`);
  if (topicRes.error) throw new Error(`Failed to load topics: ${topicRes.error.message}`);
  if (tagRes.error) throw new Error(`Failed to load niche_tags: ${tagRes.error.message}`);
  if (settingsRes.error) throw new Error(`Failed to load site_settings: ${settingsRes.error.message}`);

  const topics: Topic[] = ((topicRes.data ?? []) as Array<Omit<Topic, "proposed_by">>).map(
    (topic) => ({
      ...topic,
      proposed_by: null,
      post_count: topicPostCounts.get(topic.id) ?? 0,
    }),
  );

  return {
    categories: (catRes.data ?? []) as Category[],
    topics,
    nicheTags: (tagRes.data ?? []) as NicheTag[],
    settings: normalizeSiteSettings(settingsRes.data as Partial<SiteSettings> | null),
    demoMode: false,
  };
}

async function loadSafeProfilesMap(userIds: ReadonlyArray<string>): Promise<Map<string, SafeAuthor>> {
  const uniqueIds = Array.from(new Set(userIds.filter((id) => Boolean(id))));
  const result = new Map<string, SafeAuthor>();
  if (uniqueIds.length === 0) return result;

  const admin = createAdminSupabaseClient();
  const { data } = await admin
    .from("profiles")
    .select(SAFE_PROFILE_FIELDS)
    .in("id", uniqueIds);

  for (const row of (data ?? []) as SafeAuthor[]) {
    result.set(row.id, {
      id: row.id,
      display_name: row.display_name,
      avatar_url: row.avatar_url ? sanitizeHttpUrl(row.avatar_url) : null,
      role: row.role,
    });
  }
  return result;
}

const POST_FETCH_BATCH_SIZE = 500;
const POST_FETCH_MAX_ROWS = 2500;
const IN_FILTER_CHUNK_SIZE = 100;

async function fetchInChunks<T>(
  ids: ReadonlyArray<string>,
  fetchChunk: (chunk: string[]) => Promise<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_FILTER_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + IN_FILTER_CHUNK_SIZE));
  }
  const results = await Promise.all(chunks.map((chunk) => fetchChunk(chunk)));
  const rows: T[] = [];
  for (const res of results) {
    if (res.error) throw new Error(res.error.message);
    if (res.data) rows.push(...res.data);
  }
  return rows;
}

export async function loadRankablePosts(): Promise<{
  posts: RankablePost[];
  settings: SiteSettings;
  demoMode: boolean;
}> {
  if (!isServiceRoleConfigured()) {
    return {
      posts: DEMO_POSTS,
      settings: DEMO_SITE_SETTINGS,
      demoMode: true,
    };
  }

  const admin = createAdminSupabaseClient();

  const [catRes, topicRes, tagRes, settingsRes, domainsRes] = await Promise.all([
    admin.from("categories").select("*"),
    admin.from("topics").select("*"),
    admin.from("niche_tags").select("*"),
    admin.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    admin.from("expert_domains").select("user_id, category_id").eq("is_active", true),
  ]);

  const postRows: PostRecord[] = [];
  for (let offset = 0; offset < POST_FETCH_MAX_ROWS; offset += POST_FETCH_BATCH_SIZE) {
    const { data: batch, error: batchError } = await admin
      .from("posts")
      .select(
        "id, topic_id, category_id, author_id, title, summary, steps_markdown, best_for, limitations, status, moderation_note, is_demo, demo_seed_stats, created_at, updated_at",
      )
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + POST_FETCH_BATCH_SIZE - 1);

    if (batchError) throw new Error(`Failed to load posts: ${batchError.message}`);
    const rows = (batch ?? []) as PostRecord[];
    postRows.push(...rows);
    if (rows.length < POST_FETCH_BATCH_SIZE) break;
  }

  const settings = normalizeSiteSettings(settingsRes.data as Partial<SiteSettings> | null);
  const categoriesById = new Map<string, Category>(
    ((catRes.data ?? []) as Category[]).map((c) => [c.id, c]),
  );
  const topicsById = new Map<string, Topic>(
    ((topicRes.data ?? []) as Topic[]).map((t) => [t.id, t]),
  );
  const nicheTagsById = new Map<string, NicheTag>(
    ((tagRes.data ?? []) as NicheTag[]).map((n) => [n.id, n]),
  );
  const nicheTagSlugById = new Map<string, string>();
  for (const [id, tag] of nicheTagsById) {
    nicheTagSlugById.set(id, tag.slug);
  }

  const expertSet = new Set<string>();
  for (const row of (domainsRes.data ?? []) as Array<{ user_id: string; category_id: string }>) {
    expertSet.add(`${row.user_id}:${row.category_id}`);
  }

  if (postRows.length === 0) {
    return { posts: [], settings, demoMode: false };
  }

  const postIds = postRows.map((p) => p.id);
  const authorIds = postRows
    .map((p) => p.author_id)
    .filter((id): id is string => Boolean(id));

  const [imagesRows, postTagsRows, refsRows, reviewsRows, notesRows, profilesMap] =
    await Promise.all([
      fetchInChunks<PostImage>(postIds, async (chunk) =>
        admin
          .from("post_images")
          .select("*")
          .in("post_id", chunk)
          .order("sort_order", { ascending: true }),
      ),
      fetchInChunks<{ post_id: string; niche_tag_id: string }>(postIds, async (chunk) =>
        admin.from("post_niche_tags").select("post_id, niche_tag_id").in("post_id", chunk),
      ),
      fetchInChunks<PostReference>(postIds, async (chunk) =>
        admin
          .from("post_references")
          .select("*")
          .in("post_id", chunk)
          .order("sort_order", { ascending: true }),
      ),
      fetchInChunks<{
        post_id: string;
        user_id: string;
        practicality_score: number;
        ease_score: number;
        tried_and_worked: boolean;
        reviewer_niche_tag_ids: string[];
      }>(postIds, async (chunk) =>
        admin
          .from("reviews")
          .select(
            "post_id, user_id, practicality_score, ease_score, tried_and_worked, reviewer_niche_tag_ids",
          )
          .in("post_id", chunk),
      ),
      fetchInChunks<{ post_id: string }>(postIds, async (chunk) =>
        admin.from("expert_notes").select("post_id").in("post_id", chunk),
      ),
      loadSafeProfilesMap(authorIds),
    ]);

  const imagesByPost = new Map<string, PostImage[]>();
  for (const raw of imagesRows) {
    const url = resolvePostImageUrl(raw.storage_path);
    const img: PostImage = { ...raw, ...(url ? { url } : {}) };
    const list = imagesByPost.get(raw.post_id) ?? [];
    list.push(img);
    imagesByPost.set(raw.post_id, list);
  }

  const tagsByPost = new Map<string, NicheTag[]>();
  for (const row of postTagsRows) {
    const tag = nicheTagsById.get(row.niche_tag_id);
    if (!tag) continue;
    const list = tagsByPost.get(row.post_id) ?? [];
    list.push(tag);
    tagsByPost.set(row.post_id, list);
  }

  const refsByPost = new Map<string, PostReference[]>();
  for (const raw of refsRows) {
    const list = refsByPost.get(raw.post_id) ?? [];
    list.push(sanitizeReferenceRecord(raw));
    refsByPost.set(raw.post_id, list);
  }

  const reviewsByPost = new Map<
    string,
    Array<{
      user_id: string;
      practicality_score: number;
      ease_score: number;
      tried_and_worked: boolean;
      reviewer_niche_tag_ids: string[];
    }>
  >();
  for (const raw of reviewsRows) {
    const list = reviewsByPost.get(raw.post_id) ?? [];
    list.push(raw);
    reviewsByPost.set(raw.post_id, list);
  }

  const notesCountByPost = new Map<string, number>();
  for (const raw of notesRows) {
    notesCountByPost.set(raw.post_id, (notesCountByPost.get(raw.post_id) ?? 0) + 1);
  }

  const rankablePosts: RankablePost[] = postRows.map((post) => {
    const category = categoriesById.get(post.category_id);
    const topic = topicsById.get(post.topic_id);
    const images = imagesByPost.get(post.id) ?? [];
    const references = refsByPost.get(post.id) ?? [];
    const postReviews = reviewsByPost.get(post.id) ?? [];
    const nicheTags = tagsByPost.get(post.id) ?? [];
    const stats = computeStatsFromReviews(
      post,
      postReviews,
      references,
      expertSet,
      nicheTagSlugById,
    );

    const coverImageUrl = images.find((img) => Boolean(img.url))?.url ?? null;

    return {
      id: post.id,
      topic_id: post.topic_id,
      category_id: post.category_id,
      topicSlug: topic?.slug ?? "",
      topicTitle: topic?.title_th ?? "หัวข้อทั่วไป",
      categorySlug: category?.slug ?? "",
      categoryName: category?.name_th ?? "หมวดทั่วไป",
      title: post.title,
      summary: post.summary,
      steps_markdown: post.steps_markdown,
      best_for: post.best_for,
      limitations: post.limitations,
      status: post.status,
      is_demo: post.is_demo,
      created_at: post.created_at,
      updated_at: post.updated_at,
      author: post.author_id ? profilesMap.get(post.author_id) ?? null : null,
      coverImageUrl,
      images,
      nicheTags,
      references,
      expertNotesCount: notesCountByPost.get(post.id) ?? 0,
      stats,
    };
  });

  return { posts: rankablePosts, settings, demoMode: false };
}

export async function listRankedPosts(query: {
  sort?: string | null;
  category?: string | null;
  topic?: string | null;
  niche?: string | null;
  hasResearch?: boolean;
  q?: string | null;
  limit?: number | null;
  offset?: number | null;
}): Promise<{
  items: RankedPostItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  demoMode: boolean;
}> {
  const { posts, settings, demoMode } = await loadRankablePosts();
  const sort = parseSortMode(query.sort);
  const ranked = rankPosts(
    posts,
    {
      sort,
      categorySlug: query.category,
      topicSlug: query.topic,
      nicheTagSlug: query.niche,
      hasResearch: query.hasResearch,
      search: query.q,
    },
    settings,
  );

  const safeLimit =
    query.limit && Number.isFinite(query.limit)
      ? Math.min(APP_LIMITS.MAX_PAGE_SIZE, Math.max(1, Math.floor(query.limit)))
      : APP_LIMITS.MAX_PAGE_SIZE;
  const safeOffset =
    query.offset && Number.isFinite(query.offset)
      ? Math.max(0, Math.floor(query.offset))
      : 0;

  return {
    items: ranked.slice(safeOffset, safeOffset + safeLimit),
    total: ranked.length,
    limit: safeLimit,
    offset: safeOffset,
    hasMore: safeOffset + safeLimit < ranked.length,
    demoMode,
  };
}

export interface PostDetailPayload {
  post: RankedPostItem;
  reviews: ReviewRecord[];
  comments: CommentRecord[];
  expertNotes: ExpertNote[];
  myReview: ReviewRecord | null;
  demoMode: boolean;
}

export async function getPostDetail(
  postId: string,
  viewer: AuthenticatedSessionUser | null,
): Promise<PostDetailPayload | null> {
  if (!isServiceRoleConfigured()) {
    const found = DEMO_POSTS.find((p) => p.id === postId);
    if (!found) return null;
    const globalMean = computeGlobalWeightedMean(DEMO_POSTS);
    return {
      post: {
        ...found,
        metrics: computePostMetrics(found.stats, DEMO_SITE_SETTINGS, globalMean),
      },
      reviews: [],
      comments: [],
      expertNotes: [],
      myReview: null,
      demoMode: true,
    };
  }

  const admin = createAdminSupabaseClient();
  const { data: rawPost, error: postError } = await admin
    .from("posts")
    .select(
      "id, topic_id, category_id, author_id, title, summary, steps_markdown, best_for, limitations, status, moderation_note, is_demo, demo_seed_stats, created_at, updated_at",
    )
    .eq("id", postId)
    .maybeSingle();

  if (postError) throw new Error(`Failed to load post: ${postError.message}`);
  if (!rawPost) return null;

  const post = rawPost as PostRecord;
  const isStaff = viewer?.role === "admin" || viewer?.role === "sub_admin";
  const isOwner = Boolean(viewer && post.author_id && viewer.id === post.author_id);
  const canViewUnpublished = isStaff || isOwner;

  if (post.status !== "published" && !canViewUnpublished) {
    return null;
  }

  const [
    catRes,
    topicRes,
    tagRes,
    settingsRes,
    imagesRes,
    postTagsRes,
    refsRes,
    reviewsRes,
    commentsRes,
    notesRes,
    domainsRes,
  ] = await Promise.all([
    admin.from("categories").select("*").eq("id", post.category_id).maybeSingle(),
    admin.from("topics").select("*").eq("id", post.topic_id).maybeSingle(),
    admin.from("niche_tags").select("*"),
    admin.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    admin
      .from("post_images")
      .select("*")
      .eq("post_id", post.id)
      .order("sort_order", { ascending: true }),
    admin.from("post_niche_tags").select("niche_tag_id").eq("post_id", post.id),
    admin
      .from("post_references")
      .select("*")
      .eq("post_id", post.id)
      .order("sort_order", { ascending: true }),
    admin
      .from("reviews")
      .select("*")
      .eq("post_id", post.id)
      .order("created_at", { ascending: false }),
    admin
      .from("comments")
      .select("*")
      .eq("post_id", post.id)
      .eq("status", "published")
      .order("created_at", { ascending: true }),
    admin
      .from("expert_notes")
      .select("*")
      .eq("post_id", post.id)
      .order("created_at", { ascending: false }),
    admin
      .from("expert_domains")
      .select("user_id, category_id")
      .eq("category_id", post.category_id)
      .eq("is_active", true),
  ]);

  const settings = normalizeSiteSettings(settingsRes.data as Partial<SiteSettings> | null);
  const category = catRes.data as Category | null;
  const topic = topicRes.data as Topic | null;
  const allTags = (tagRes.data ?? []) as NicheTag[];
  const nicheTagsById = new Map<string, NicheTag>(allTags.map((t) => [t.id, t]));
  const nicheTagSlugById = new Map<string, string>(allTags.map((t) => [t.id, t.slug]));

  const expertSet = new Set<string>();
  for (const row of (domainsRes.data ?? []) as Array<{ user_id: string; category_id: string }>) {
    expertSet.add(`${row.user_id}:${row.category_id}`);
  }

  const rawReviews = (reviewsRes.data ?? []) as ReviewRecord[];
  const rawComments = (commentsRes.data ?? []) as CommentRecord[];
  const rawNotes = (notesRes.data ?? []) as ExpertNote[];

  const profileIds: string[] = [];
  if (post.author_id) profileIds.push(post.author_id);
  for (const r of rawReviews) profileIds.push(r.user_id);
  for (const c of rawComments) {
    if (c.user_id) profileIds.push(c.user_id);
  }
  for (const n of rawNotes) profileIds.push(n.expert_id);

  const profilesMap = await loadSafeProfilesMap(profileIds);

  const images: PostImage[] = ((imagesRes.data ?? []) as PostImage[]).map((img) => {
    const url = resolvePostImageUrl(img.storage_path);
    return { ...img, ...(url ? { url } : {}) };
  });

  const nicheTags: NicheTag[] = ((postTagsRes.data ?? []) as Array<{ niche_tag_id: string }>)
    .map((row) => nicheTagsById.get(row.niche_tag_id))
    .filter((tag): tag is NicheTag => Boolean(tag));

  const references: PostReference[] = ((refsRes.data ?? []) as PostReference[]).map(
    sanitizeReferenceRecord,
  );

  const reviews: ReviewRecord[] = rawReviews.map((review) => ({
    ...review,
    author: profilesMap.get(review.user_id),
    is_domain_expert: expertSet.has(`${review.user_id}:${post.category_id}`),
  }));

  const comments: CommentRecord[] = rawComments.map((comment) => ({
    ...comment,
    author: comment.user_id ? profilesMap.get(comment.user_id) ?? null : null,
  }));

  const expertNotes: ExpertNote[] = rawNotes.map((note) => ({
    ...note,
    expert: profilesMap.get(note.expert_id),
  }));

  const stats = computeStatsFromReviews(
    post,
    rawReviews,
    references,
    expertSet,
    nicheTagSlugById,
  );

  const rankablePost: RankablePost = {
    id: post.id,
    topic_id: post.topic_id,
    category_id: post.category_id,
    topicSlug: topic?.slug ?? "",
    topicTitle: topic?.title_th ?? "หัวข้อทั่วไป",
    categorySlug: category?.slug ?? "",
    categoryName: category?.name_th ?? "หมวดทั่วไป",
    title: post.title,
    summary: post.summary,
    steps_markdown: post.steps_markdown,
    best_for: post.best_for,
    limitations: post.limitations,
    status: post.status,
    moderation_note: canViewUnpublished ? post.moderation_note : null,
    is_demo: post.is_demo,
    created_at: post.created_at,
    updated_at: post.updated_at,
    author: post.author_id ? profilesMap.get(post.author_id) ?? null : null,
    coverImageUrl: images.find((img) => Boolean(img.url))?.url ?? null,
    images,
    nicheTags,
    references,
    expertNotesCount: expertNotes.length,
    stats,
  };

  const { posts: publishedPool } = await loadRankablePosts();
  const globalMean = computeGlobalWeightedMean(publishedPool);

  const myReview = viewer
    ? reviews.find((review) => review.user_id === viewer.id) ?? null
    : null;

  return {
    post: {
      ...rankablePost,
      metrics: computePostMetrics(rankablePost.stats, settings, globalMean),
    },
    reviews,
    comments,
    expertNotes,
    myReview,
    demoMode: false,
  };
}
