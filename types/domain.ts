export type UserRole = "user" | "sub_admin" | "admin";

export type TopicStatus = "approved" | "pending" | "merged" | "rejected";

export type PostStatus = "published" | "hidden" | "removed";

export type ReferenceType = "research" | "book" | "article" | "experience";

export type CommentStatus = "published" | "hidden" | "removed";

export type ExpertApplicationStatus = "pending" | "approved" | "rejected" | "revoked";

export type ExpertNoteType = "recommended" | "caution" | "citation_issue" | "context";

export type ReportTargetType = "post" | "comment" | "review" | "reference";

export type ReportStatus = "open" | "resolved" | "dismissed";

export type PostSortMode = "majority" | "niche" | "expert" | "references" | "newest";

export interface PublicProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: UserRole;
  is_banned: boolean;
  suspended_until: string | null;
  suspend_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedSessionUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  isAdmin: boolean;
  isSubAdmin: boolean;
  isBanned: boolean;
  suspendedUntil: string | null;
  expertCategoryIds: string[];
}

export interface Category {
  id: string;
  slug: string;
  name_th: string;
  name_en: string | null;
  description: string;
  icon_name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Topic {
  id: string;
  category_id: string;
  slug: string;
  title_th: string;
  description: string;
  status: TopicStatus;
  merged_into_id: string | null;
  proposed_by: string | null;
  created_at: string;
  updated_at: string;
  post_count?: number;
}

export interface NicheTag {
  id: string;
  slug: string;
  label_th: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface PostImage {
  id: string;
  post_id: string;
  storage_path: string;
  alt_text: string;
  sort_order: number;
  created_at: string;
  url?: string;
}

export interface PostReference {
  id: string;
  post_id: string;
  ref_type: ReferenceType;
  title: string;
  authors: string;
  publication_year: number | null;
  source_name: string;
  url: string | null;
  doi: string | null;
  notes: string;
  sort_order: number;
  created_at: string;
}

export interface NicheTagStat {
  nicheTagSlug: string;
  reviewCount: number;
  workedCount: number;
  avgPracticality: number;
  avgEase: number;
}

export interface DemoSeedStats {
  avgPracticality: number;
  avgEase: number;
  reviewCount: number;
  workedCount: number;
  expertAvgPracticality: number | null;
  expertReviewCount: number;
  nicheTagStats: NicheTagStat[];
}

export interface PostRecord {
  id: string;
  topic_id: string;
  category_id: string;
  author_id: string | null;
  title: string;
  summary: string;
  steps_markdown: string;
  best_for: string;
  limitations: string;
  status: PostStatus;
  moderation_note: string | null;
  is_demo: boolean;
  demo_seed_stats: DemoSeedStats | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewRecord {
  id: string;
  post_id: string;
  user_id: string;
  practicality_score: number;
  ease_score: number;
  tried_and_worked: boolean;
  reviewer_niche_tag_ids: string[];
  comment: string;
  created_at: string;
  updated_at: string;
  author?: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role">;
  is_domain_expert?: boolean;
}

export interface CommentRecord {
  id: string;
  post_id: string;
  user_id: string | null;
  parent_id: string | null;
  body: string;
  status: CommentStatus;
  created_at: string;
  updated_at: string;
  author?: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role"> | null;
}

export interface ExpertApplication {
  id: string;
  user_id: string;
  category_id: string;
  headline: string;
  credentials_summary: string;
  portfolio_url: string | null;
  evidence_paths: string[];
  status: ExpertApplicationStatus;
  admin_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  applicant?: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role">;
  category?: Pick<Category, "id" | "slug" | "name_th">;
}

export interface ExpertDomain {
  user_id: string;
  category_id: string;
  granted_by: string | null;
  is_active: boolean;
  granted_at: string;
  revoked_at: string | null;
}

export interface ExpertNote {
  id: string;
  post_id: string;
  expert_id: string;
  note_type: ExpertNoteType;
  body: string;
  created_at: string;
  updated_at: string;
  expert?: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role">;
}

export interface ReportRecord {
  id: string;
  reporter_id: string | null;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
  details: string;
  status: ReportStatus;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  target_preview?: string | null;
  post_id?: string | null;
  reporter?: {
    id: string;
    display_name: string;
    avatar_url?: string | null;
    role: UserRole | (string & {});
  } | null;
}

export interface ProfileActivityStats {
  postsCount: number;
  reviewsCount: number;
  commentsCount: number;
  expertNotesCount: number;
  topicsCount: number;
  applicationsCount: number;
}

export interface ProfilePostSummary {
  id: string;
  title: string;
  summary: string;
  status: PostStatus;
  moderation_note: string | null;
  categoryName: string;
  topicTitle: string;
  created_at: string;
  updated_at: string;
}

export interface ProfileReviewSummary {
  id: string;
  post_id: string;
  postTitle: string;
  practicality_score: number;
  ease_score: number;
  tried_and_worked: boolean;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface ProfileCommentSummary {
  id: string;
  post_id: string;
  postTitle: string;
  body: string;
  status: CommentStatus;
  created_at: string;
}

export interface ProfileExpertNoteSummary {
  id: string;
  post_id: string;
  postTitle: string;
  note_type: ExpertNoteType;
  body: string;
  created_at: string;
}

export interface ProfileDashboardData {
  id: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  role: UserRole;
  is_banned: boolean;
  suspended_until: string | null;
  suspend_reason: string | null;
  created_at: string;
  updated_at: string;
  expertCategoryIds: string[];
  stats: ProfileActivityStats;
  myPosts: ProfilePostSummary[];
  myReviews: ProfileReviewSummary[];
  myComments: ProfileCommentSummary[];
  myExpertNotes: ProfileExpertNoteSummary[];
  myTopics: Topic[];
  myApplications: ExpertApplication[];
}

export interface SiteSettings {
  id: number;
  site_name: string;
  site_tagline: string;
  announcement_enabled: boolean;
  announcement_text: string;
  hero_title: string;
  hero_subtitle: string;
  bayesian_m: number;
  hidden_gem_min_reviews: number;
  hidden_gem_max_reviews: number;
  hidden_gem_min_score: number;
  allow_new_posts: boolean;
  allow_expert_applications: boolean;
  allow_comments: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  actor_role: UserRole;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RankingInputStats {
  avgPracticality: number;
  avgEase: number;
  reviewCount: number;
  workedCount: number;
  expertAvgPracticality: number | null;
  expertReviewCount: number;
  referenceCount: number;
  researchReferenceCount: number;
  hasResearch: boolean;
  nicheTagStats: NicheTagStat[];
  isDemo: boolean;
}

export interface PostMetrics {
  avgPracticality: number;
  avgEase: number;
  weightedMean: number;
  bayesianScore: number;
  reviewCount: number;
  workedCount: number;
  workedRate: number;
  wilsonLowerBound: number;
  expertAvgPracticality: number | null;
  expertReviewCount: number;
  referenceCount: number;
  researchReferenceCount: number;
  hasResearch: boolean;
  isHiddenGem: boolean;
  isDemoStats: boolean;
  nicheBreakdown: Array<
    NicheTagStat & {
      weightedMean: number;
      workedRate: number;
      wilsonLowerBound: number;
    }
  >;
}

export interface RankablePost {
  id: string;
  topic_id: string;
  category_id: string;
  topicSlug: string;
  topicTitle: string;
  categorySlug: string;
  categoryName: string;
  title: string;
  summary: string;
  steps_markdown: string;
  best_for: string;
  limitations: string;
  status: PostStatus;
  moderation_note?: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  author: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "role"> | null;
  coverImageUrl: string | null;
  images: PostImage[];
  nicheTags: NicheTag[];
  references: PostReference[];
  expertNotesCount: number;
  stats: RankingInputStats;
}

export interface RankedPostItem extends RankablePost {
  metrics: PostMetrics;
}

export interface RankPostsOptions {
  sort?: PostSortMode;
  categorySlug?: string | null;
  topicSlug?: string | null;
  nicheTagSlug?: string | null;
  hasResearch?: boolean;
  search?: string | null;
  globalMean?: number;
}
