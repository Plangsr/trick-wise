import type {
  AdminAuditLog,
  AuthenticatedSessionUser,
  Category,
  CommentRecord,
  ExpertApplication,
  ExpertNote,
  NicheTag,
  PostRecord,
  PublicProfile,
  RankedPostItem,
  ReportRecord,
  ReviewRecord,
  SiteSettings,
  Topic,
} from "@/types/domain";

export type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; details?: unknown };

export interface TopicWithCount extends Topic {
  postCount?: number;
  post_count?: number;
  categoryName?: string;
  categorySlug?: string;
}

export interface MetaPayload {
  demoMode: boolean;
  settings: SiteSettings;
  categories: Category[];
  topics: TopicWithCount[];
  nicheTags: NicheTag[];
}

export interface PostsListPayload {
  demoMode: boolean;
  items: RankedPostItem[];
  total: number;
  page?: number;
  pageSize?: number;
  settings?: SiteSettings;
  globalMean?: number;
}

export interface PostDetailPayload {
  demoMode: boolean;
  post: RankedPostItem;
  reviews: ReviewRecord[];
  comments: CommentRecord[];
  expertNotes: ExpertNote[];
  myReview?: ReviewRecord | null;
  canWriteExpertNote?: boolean;
  canDeletePost?: boolean;
  settings?: SiteSettings;
}

export interface VerifiedExpertDirectoryItem {
  user_id: string;
  category_id: string;
  headline?: string | null;
  credentials_summary?: string | null;
  granted_at: string;
  profile: Pick<PublicProfile, "id" | "display_name" | "avatar_url" | "bio" | "role">;
  category: Pick<Category, "id" | "slug" | "name_th" | "icon_name">;
  expertNotesCount?: number;
  expertReviewsCount?: number;
}

export interface ExpertsDirectoryPayload {
  demoMode: boolean;
  experts: VerifiedExpertDirectoryItem[];
  myApplications?: ExpertApplication[];
}

export interface ProfilePayload {
  demoMode?: boolean;
  profile: PublicProfile;
  expertCategories?: Array<Pick<Category, "id" | "slug" | "name_th">>;
  stats?: {
    postsCount?: number;
    reviewsCount?: number;
    commentsCount?: number;
  };
}

export interface AdminOverviewPayload {
  demoMode?: boolean;
  counts?: {
    users?: number;
    posts?: number;
    publishedPosts?: number;
    reviews?: number;
    comments?: number;
    openReports?: number;
    pendingTopics?: number;
    pendingExperts?: number;
    verifiedExperts?: number;
  };
  recentAuditLogs?: AdminAuditLog[];
  recentReports?: ReportRecord[];
}

export interface AuthMePayload {
  demoMode?: boolean;
  user: AuthenticatedSessionUser | null;
}

export interface AdminEvidenceLinkItem {
  path: string;
  url: string | null;
  fileName?: string;
  expiresInSeconds?: number;
}

export interface AdminUserItem extends PublicProfile {
  expertCategoryIds?: string[];
}

export interface AdminPostItem extends PostRecord {
  author?: Pick<PublicProfile, "id" | "display_name" | "role"> | null;
  category?: Pick<Category, "id" | "slug" | "name_th"> | null;
  topic?: Pick<Topic, "id" | "slug" | "title_th"> | null;
}
