"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Calendar,
  Camera,
  CheckCircle2,
  FileText,
  Layers,
  Lock,
  MessageSquare,
  Pencil,
  PlusSquare,
  ShieldAlert,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { apiFetch, formatThaiDate, formatThaiDateTime, isRecord } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { RoleBadge, StarRatingDisplay, VerifiedExpertBadge } from "@/app/components/Badges";
import { SafeImage } from "@/app/components/SafeImage";
import {
  APP_LIMITS,
  EXPERT_APPLICATION_STATUS_LABELS,
  EXPERT_NOTE_TYPE_LABELS,
  POST_STATUS_LABELS,
  TOPIC_STATUS_LABELS,
  USER_ROLE_LABELS,
} from "@/lib/constants";
import type {
  ExpertApplicationStatus,
  PostStatus,
  ProfileDashboardData,
  PublicProfile,
  TopicStatus,
} from "@/types/domain";

type ActivityTab = "posts" | "reviews" | "comments_notes" | "topics_apps";

function normalizeProfileDashboard(
  raw: unknown,
  fallbackUser: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    role: PublicProfile["role"];
    isBanned: boolean;
    suspendedUntil: string | null;
    expertCategoryIds: string[];
  },
): ProfileDashboardData | null {
  if (!isRecord(raw)) return null;

  const base = isRecord(raw.profile) ? raw.profile : raw;
  if (typeof base.display_name !== "string" || typeof base.bio !== "string") {
    return null;
  }

  const rawStats = isRecord(raw.stats) ? raw.stats : {};
  const myPosts = Array.isArray(raw.myPosts)
    ? (raw.myPosts as ProfileDashboardData["myPosts"])
    : [];
  const myReviews = Array.isArray(raw.myReviews)
    ? (raw.myReviews as ProfileDashboardData["myReviews"])
    : [];
  const myComments = Array.isArray(raw.myComments)
    ? (raw.myComments as ProfileDashboardData["myComments"])
    : [];
  const myExpertNotes = Array.isArray(raw.myExpertNotes)
    ? (raw.myExpertNotes as ProfileDashboardData["myExpertNotes"])
    : [];
  const myTopics = Array.isArray(raw.myTopics)
    ? (raw.myTopics as ProfileDashboardData["myTopics"])
    : [];
  const myApplications = Array.isArray(raw.myApplications)
    ? (raw.myApplications as ProfileDashboardData["myApplications"])
    : [];

  return {
    id: typeof base.id === "string" ? base.id : fallbackUser.id,
    display_name: base.display_name,
    bio: base.bio,
    avatar_url: typeof base.avatar_url === "string" ? base.avatar_url : null,
    role:
      base.role === "admin" || base.role === "sub_admin" || base.role === "user"
        ? base.role
        : fallbackUser.role,
    is_banned:
      typeof base.is_banned === "boolean" ? base.is_banned : fallbackUser.isBanned,
    suspended_until:
      typeof base.suspended_until === "string"
        ? base.suspended_until
        : base.suspended_until === null
          ? null
          : fallbackUser.suspendedUntil,
    suspend_reason:
      typeof base.suspend_reason === "string" ? base.suspend_reason : null,
    created_at: typeof base.created_at === "string" ? base.created_at : "",
    updated_at: typeof base.updated_at === "string" ? base.updated_at : "",
    expertCategoryIds: Array.isArray(raw.expertCategoryIds)
      ? (raw.expertCategoryIds as string[])
      : Array.isArray(base.expertCategoryIds)
        ? (base.expertCategoryIds as string[])
        : fallbackUser.expertCategoryIds,
    stats: {
      postsCount:
        typeof rawStats.postsCount === "number" ? rawStats.postsCount : myPosts.length,
      reviewsCount:
        typeof rawStats.reviewsCount === "number"
          ? rawStats.reviewsCount
          : myReviews.length,
      commentsCount:
        typeof rawStats.commentsCount === "number"
          ? rawStats.commentsCount
          : myComments.length,
      expertNotesCount:
        typeof rawStats.expertNotesCount === "number"
          ? rawStats.expertNotesCount
          : myExpertNotes.length,
      topicsCount:
        typeof rawStats.topicsCount === "number"
          ? rawStats.topicsCount
          : myTopics.length,
      applicationsCount:
        typeof rawStats.applicationsCount === "number"
          ? rawStats.applicationsCount
          : myApplications.length,
    },
    myPosts,
    myReviews,
    myComments,
    myExpertNotes,
    myTopics,
    myApplications,
  };
}

function getPostStatusBadgeClass(status: PostStatus): string {
  if (status === "published") {
    return "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200";
  }
  if (status === "hidden") {
    return "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200";
  }
  return "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200";
}

function getTopicStatusBadgeClass(status: TopicStatus): string {
  if (status === "approved") {
    return "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200";
  }
  if (status === "pending") {
    return "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200";
  }
  if (status === "rejected") {
    return "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200";
  }
  return "border-border-strong bg-surface-muted text-ink-secondary";
}

function getAppStatusBadgeClass(status: ExpertApplicationStatus): string {
  if (status === "approved") {
    return "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200";
  }
  if (status === "pending") {
    return "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200";
  }
  if (status === "rejected") {
    return "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200";
  }
  return "border-border-strong bg-surface-muted text-ink-secondary";
}

export function ProfileClient() {
  const router = useRouter();
  const { user, authLoaded, demoMode, categories, refreshUser, refreshMeta, signOut } =
    useAppShell();

  const [dashboard, setDashboard] = useState<ProfileDashboardData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  // Avatar upload / clear state
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);

  // Profile form save state
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // Activity hub state
  const [activeTab, setActiveTab] = useState<ActivityTab>("posts");
  const [activityBusyId, setActivityBusyId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);

  // PDPA Account Deletion Modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    if (!user || demoMode) {
      setDashboard(null);
      setProfileLoading(false);
      setProfileLoaded(false);
      setProfileLoadError(null);
      return;
    }

    setProfileLoading(true);
    setProfileLoadError(null);
    const res = await apiFetch<unknown>("/api/profile");
    const normalized = res.ok ? normalizeProfileDashboard(res.data, user) : null;
    if (!res.ok || !normalized) {
      setProfileLoaded(false);
      setProfileLoadError(
        res.error ||
          "ไม่สามารถโหลดข้อมูลโปรไฟล์ปัจจุบันได้ ระบบปิดการแก้ไขชั่วคราวเพื่อป้องกันการบันทึกทับข้อมูลเดิม",
      );
      setProfileLoading(false);
      return;
    }

    setDashboard(normalized);
    setDisplayName(normalized.display_name);
    setBio(normalized.bio);
    setProfileLoaded(true);
    setProfileLoading(false);
  }, [user, demoMode]);

  useEffect(() => {
    if (!authLoaded) return;
    void loadProfile();
  }, [authLoaded, loadProfile]);

  const effectiveBanned = dashboard ? dashboard.is_banned : Boolean(user?.isBanned);
  const effectiveSuspendedUntil = dashboard
    ? dashboard.suspended_until
    : user?.suspendedUntil ?? null;
  const isActivelySuspended = useMemo(() => {
    if (!effectiveSuspendedUntil) return false;
    const ts = new Date(effectiveSuspendedUntil).getTime();
    return Number.isFinite(ts) && ts > Date.now();
  }, [effectiveSuspendedUntil]);
  const isRestricted = effectiveBanned || isActivelySuspended;

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAvatarError(null);
    setAvatarSuccess(null);

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setAvatarError("รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG และ WebP เท่านั้น");
      return;
    }
    if (file.size > APP_LIMITS.MAX_POST_IMAGE_BYTES) {
      setAvatarError("ขนาดไฟล์รูปโปรไฟล์ต้องไม่เกิน 5 MB");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setAvatarBusy(true);
    const uploadRes = await apiFetch<{
      storage_path?: string;
      storagePath?: string;
      path?: string;
    }>("/api/uploads/post-image", {
      method: "POST",
      body: formData,
    });

    if (!uploadRes.ok || !uploadRes.data) {
      setAvatarBusy(false);
      setAvatarError(uploadRes.error || "อัปโหลดรูปโปรไฟล์ไม่สำเร็จ");
      return;
    }

    const storagePath =
      uploadRes.data.storage_path ?? uploadRes.data.storagePath ?? uploadRes.data.path ?? "";
    if (!storagePath) {
      setAvatarBusy(false);
      setAvatarError("ไม่พบที่อยู่ไฟล์รูปภาพจากเซิร์ฟเวอร์");
      return;
    }

    const patchRes = await apiFetch<{ profile: PublicProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ avatar_storage_path: storagePath }),
    });
    setAvatarBusy(false);

    if (!patchRes.ok) {
      setAvatarError(patchRes.error || "ไม่สามารถบันทึกรูปโปรไฟล์ใหม่ได้");
      return;
    }

    setAvatarSuccess("เปลี่ยนรูปโปรไฟล์เรียบร้อยแล้ว");
    await refreshUser();
    await loadProfile();
  };

  const handleClearAvatar = async () => {
    setAvatarError(null);
    setAvatarSuccess(null);
    setAvatarBusy(true);

    const res = await apiFetch<{ profile: PublicProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ clear_avatar: true }),
    });
    setAvatarBusy(false);

    if (!res.ok) {
      setAvatarError(res.error || "ไม่สามารถลบรูปโปรไฟล์ได้");
      return;
    }

    setAvatarSuccess("ลบรูปโปรไฟล์เรียบร้อยแล้ว");
    await refreshUser();
    await loadProfile();
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (isRestricted) {
      setSaveError("บัญชีของคุณอยู่ระหว่างถูกระงับสิทธิ์ จึงไม่สามารถแก้ไขข้อมูลโปรไฟล์ได้");
      return;
    }

    if (!profileLoaded) {
      setSaveError("กรุณารอให้ระบบโหลดข้อมูลโปรไฟล์ปัจจุบันให้สำเร็จก่อนบันทึก");
      return;
    }

    if (!displayName.trim()) {
      setSaveError("กรุณาระบุชื่อแสดงผล");
      return;
    }

    setSaving(true);
    const res = await apiFetch<{ profile: PublicProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({
        display_name: displayName.trim(),
        bio: bio.trim(),
      }),
    });
    setSaving(false);

    if (!res.ok) {
      setSaveError(res.error || "ไม่สามารถบันทึกข้อมูลโปรไฟล์ได้");
      return;
    }

    if (res.data?.profile) {
      setDisplayName(res.data.profile.display_name);
      setBio(res.data.profile.bio ?? "");
    }
    setSaveSuccess("บันทึกโปรไฟล์เรียบร้อยแล้ว");
    await refreshUser();
    await loadProfile();
  };

  const handleDeleteOwnPost = async (postId: string) => {
    setActivityError(null);
    setActivityNotice(null);
    setActivityBusyId(`post:${postId}`);
    const res = await apiFetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: "DELETE",
    });
    setActivityBusyId(null);
    if (!res.ok) {
      setActivityError(res.error || "ไม่สามารถลบโพสต์ได้");
      return;
    }
    setConfirmDeletePostId(null);
    setActivityNotice("ลบโพสต์ของคุณเรียบร้อยแล้ว");
    await loadProfile();
    void refreshMeta();
  };

  const handleDeleteOwnReview = async (postId: string, reviewId: string) => {
    setActivityError(null);
    setActivityNotice(null);
    setActivityBusyId(`review:${reviewId}`);
    const res = await apiFetch(`/api/posts/${encodeURIComponent(postId)}/reviews`, {
      method: "DELETE",
    });
    setActivityBusyId(null);
    if (!res.ok) {
      setActivityError(res.error || "ไม่สามารถลบรีวิวได้");
      return;
    }
    setActivityNotice("ลบรีวิวของคุณเรียบร้อยแล้ว");
    await loadProfile();
  };

  const handleDeleteOwnComment = async (commentId: string) => {
    setActivityError(null);
    setActivityNotice(null);
    setActivityBusyId(`comment:${commentId}`);
    const res = await apiFetch(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: "DELETE",
    });
    setActivityBusyId(null);
    if (!res.ok) {
      setActivityError(res.error || "ไม่สามารถลบความคิดเห็นได้");
      return;
    }
    setActivityNotice("ลบความคิดเห็นของคุณเรียบร้อยแล้ว");
    await loadProfile();
  };

  const handleDeleteOwnExpertNote = async (noteId: string) => {
    setActivityError(null);
    setActivityNotice(null);
    setActivityBusyId(`note:${noteId}`);
    const res = await apiFetch(`/api/expert-notes/${encodeURIComponent(noteId)}`, {
      method: "DELETE",
    });
    setActivityBusyId(null);
    if (!res.ok) {
      setActivityError(res.error || "ไม่สามารถลบหมายเหตุผู้เชี่ยวชาญได้");
      return;
    }
    setActivityNotice("ลบหมายเหตุผู้เชี่ยวชาญเรียบร้อยแล้ว");
    await loadProfile();
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteError("กรุณาพิมพ์คำว่า DELETE เพื่อยืนยันการลบบัญชีถาวร");
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const res = await apiFetch("/api/profile", {
      method: "DELETE",
    });
    setDeleting(false);

    if (!res.ok) {
      setDeleteError(res.error || "ไม่สามารถลบบัญชีได้");
      return;
    }

    await signOut();
    setDeleteModalOpen(false);
    router.push("/");
    router.refresh();
  };

  if (!authLoaded) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
        <div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="tw-card p-8 text-center">
          <Lock className="mx-auto h-10 w-10 text-ink-muted" strokeWidth={1.75} />
          <h1 className="mt-4 text-xl font-bold text-ink">เข้าสู่ระบบเพื่อจัดการโปรไฟล์</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            {demoMode
              ? "โหมดสาธิต UI — ระบบโปรไฟล์เปิดใช้งานเมื่อเชื่อมต่อฐานข้อมูล Supabase แล้ว"
              : "แก้ไขชื่อแสดงผล ดูประวัติโพสต์และรีวิว ตราผู้เชี่ยวชาญ หรือจัดการข้อมูลส่วนบุคคลตามสิทธิ์ PDPA"}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/auth/login?next=/profile" className="tw-btn-primary">
              เข้าสู่ระบบ
            </Link>
            <Link href="/auth/register?next=/profile" className="tw-btn-secondary">
              สมัครสมาชิก
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeAvatarUrl = dashboard ? dashboard.avatar_url : user.avatarUrl;
  const activeDisplayName = dashboard?.display_name || user.displayName;
  const activeRole = dashboard?.role || user.role;
  const activeExpertIds = dashboard?.expertCategoryIds ?? user.expertCategoryIds;
  const expertCategoryNames = activeExpertIds
    .map((id) => categories.find((c) => c.id === id)?.name_th)
    .filter((name): name is string => Boolean(name));

  const stats = dashboard?.stats ?? {
    postsCount: 0,
    reviewsCount: 0,
    commentsCount: 0,
    expertNotesCount: 0,
    topicsCount: 0,
    applicationsCount: 0,
  };

  const kpiCards: Array<{
    key: string;
    label: string;
    count: number;
    tab: ActivityTab;
    icon: typeof FileText;
  }> = [
    { key: "posts", label: "โพสต์ทริก", count: stats.postsCount, tab: "posts", icon: FileText },
    { key: "reviews", label: "รีวิวที่ให้คะแนน", count: stats.reviewsCount, tab: "reviews", icon: Star },
    {
      key: "comments",
      label: "ความคิดเห็น",
      count: stats.commentsCount,
      tab: "comments_notes",
      icon: MessageSquare,
    },
    {
      key: "expertNotes",
      label: "หมายเหตุผู้เชี่ยวชาญ",
      count: stats.expertNotesCount,
      tab: "comments_notes",
      icon: BadgeCheck,
    },
    {
      key: "topics",
      label: "หัวข้อที่เสนอ",
      count: stats.topicsCount,
      tab: "topics_apps",
      icon: Layers,
    },
    {
      key: "applications",
      label: "คำขอผู้เชี่ยวชาญ",
      count: stats.applicationsCount,
      tab: "topics_apps",
      icon: ShieldCheck,
    },
  ];

  const myPosts = dashboard?.myPosts ?? [];
  const myReviews = dashboard?.myReviews ?? [];
  const myComments = dashboard?.myComments ?? [];
  const myExpertNotes = dashboard?.myExpertNotes ?? [];
  const myTopics = dashboard?.myTopics ?? [];
  const myApplications = dashboard?.myApplications ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">
          แดชบอร์ดโปรไฟล์และกิจกรรมของฉัน
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          จัดการข้อมูลสาธารณะ ติดตามโพสต์ รีวิว ความคิดเห็น และสิทธิ์ข้อมูลส่วนบุคคลตามหลัก PDPA
        </p>
      </div>

      {/* Restriction Alert Banner */}
      {isRestricted && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 text-xs leading-relaxed ${
            effectiveBanned
              ? "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
              : "border-amber-300/80 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} />
            <div className="space-y-1">
              <p className="text-sm font-bold">
                {effectiveBanned
                  ? "บัญชีของคุณถูกระงับการใช้งานถาวร (Banned)"
                  : "บัญชีของคุณอยู่ระหว่างถูกระงับสิทธิ์ชั่วคราว (Suspended)"}
              </p>
              {!effectiveBanned && effectiveSuspendedUntil && (
                <p>
                  ระยะเวลาระงับสิทธิ์ถึง:{" "}
                  <strong className="font-semibold">
                    {formatThaiDateTime(effectiveSuspendedUntil)}
                  </strong>
                </p>
              )}
              {dashboard?.suspend_reason && (
                <p>
                  เหตุผลจากผู้ดูแลระบบ:{" "}
                  <strong className="font-semibold">{dashboard.suspend_reason}</strong>
                </p>
              )}
              <p className="opacity-90">
                ระหว่างถูกระงับสิทธิ์ คุณไม่สามารถแก้ไขข้อมูลสาธารณะหรือโพสต์เนื้อหาใหม่ได้
                แต่ยังสามารถใช้สิทธิ์ลบข้อมูลส่วนบุคคลและลบบัญชีตามหลัก PDPA ได้ตามปกติ
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Profile Header Card */}
      <div className="tw-card p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand-border bg-brand-soft text-xl font-bold text-brand-800 dark:text-brand-200">
              {activeAvatarUrl ? (
                <SafeImage
                  src={activeAvatarUrl}
                  alt={activeDisplayName}
                  className="h-full w-full object-cover"
                  fallbackClassName="flex h-full w-full items-center justify-center text-brand-800 dark:text-brand-200"
                  fallbackContent={(activeDisplayName || "U").slice(0, 1).toUpperCase()}
                />
              ) : (
                (activeDisplayName || "U").slice(0, 1).toUpperCase()
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xl font-bold text-ink">{activeDisplayName}</p>
                <RoleBadge role={activeRole} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span>สิทธิ์บัญชี: {USER_ROLE_LABELS[activeRole]}</span>
                {dashboard?.created_at && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                    สมาชิกตั้งแต่ {formatThaiDate(dashboard.created_at)}
                  </span>
                )}
              </div>

              {!demoMode && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label
                    className={`tw-btn-secondary py-1.5 text-xs ${
                      avatarBusy || isRestricted
                        ? "pointer-events-none opacity-50"
                        : "cursor-pointer"
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {avatarBusy ? "กำลังดำเนินการ..." : "เปลี่ยนรูปโปรไฟล์"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={avatarBusy || isRestricted}
                      onChange={handleAvatarUpload}
                    />
                  </label>
                  {activeAvatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy || isRestricted}
                      onClick={() => void handleClearAvatar()}
                      className="tw-btn-ghost py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ลบรูป
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {(activeRole === "admin" || activeRole === "sub_admin") && (
              <Link href="/admin" className="tw-btn-primary py-2 text-xs">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                {activeRole === "admin" ? "Admin Console" : "Sub-Admin Console"}
              </Link>
            )}
            <Link href="/submit" className="tw-btn-secondary py-2 text-xs">
              <PlusSquare className="h-4 w-4" strokeWidth={1.75} />
              แชร์ทริกใหม่
            </Link>
            <Link href="/experts" className="tw-btn-secondary py-2 text-xs">
              <BadgeCheck className="h-4 w-4" strokeWidth={1.75} />
              ยื่นรับรองผู้เชี่ยวชาญ
            </Link>
          </div>
        </div>

        {avatarError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{avatarError}</span>
          </div>
        )}
        {avatarSuccess && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{avatarSuccess}</span>
          </div>
        )}

        {expertCategoryNames.length > 0 && (
          <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-ink-muted">
              หมวดหมู่ผู้เชี่ยวชาญที่รับรองแล้ว
            </p>
            <div className="flex flex-wrap gap-2">
              {expertCategoryNames.map((name) => (
                <VerifiedExpertBadge key={name} categoryName={name} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 6 Activity KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const isSelectedTab = activeTab === card.tab;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setActiveTab(card.tab)}
              className={`tw-card flex flex-col items-start justify-between p-4 text-left transition-colors ${
                isSelectedTab
                  ? "border-brand-border bg-brand-soft/60"
                  : "hover:border-border-strong"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2 text-ink-muted">
                <span className="text-xs font-medium">{card.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
              </div>
              <p className="tabular-nums-mono mt-2 text-2xl font-bold text-ink">
                {profileLoading ? "—" : card.count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Interactive Activity Hub Tabs */}
      <section className="tw-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="text-base font-bold text-ink">ศูนย์รวมกิจกรรมของฉัน</h2>
            <p className="text-xs text-ink-muted">
              ดูและจัดการโพสต์ รีวิว ความคิดเห็น และคำขอทั้งหมดของคุณได้ในที่เดียว
            </p>
          </div>
        </div>

        <div
          className="mt-4 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border bg-surface-muted/50 p-1.5 no-scrollbar"
          role="tablist"
          aria-label="หมวดกิจกรรมของฉัน"
        >
          {(
            [
              { id: "posts", label: `โพสต์ของฉัน (${stats.postsCount})` },
              { id: "reviews", label: `รีวิวของฉัน (${stats.reviewsCount})` },
              {
                id: "comments_notes",
                label: `ความคิดเห็น & หมายเหตุ (${stats.commentsCount + stats.expertNotesCount})`,
              },
              {
                id: "topics_apps",
                label: `หัวข้อ & คำขอผู้เชี่ยวชาญ (${stats.topicsCount + stats.applicationsCount})`,
              },
            ] as Array<{ id: ActivityTab; label: string }>
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(item.id);
                  setActivityError(null);
                  setActivityNotice(null);
                }}
                className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-brand text-white dark:bg-brand-light dark:text-slate-950"
                    : "text-ink-secondary hover:bg-surface hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {activityError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{activityError}</span>
          </div>
        )}

        {activityNotice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{activityNotice}</span>
          </div>
        )}

        <div className="mt-5">
          {profileLoading ? (
            <div className="space-y-3">
              <div className="h-20 animate-pulse rounded-xl bg-surface-muted" />
              <div className="h-20 animate-pulse rounded-xl bg-surface-muted" />
            </div>
          ) : activeTab === "posts" ? (
            myPosts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-8 text-center">
                <p className="text-sm font-semibold text-ink">คุณยังไม่มีโพสต์ทริกที่แชร์ไว้</p>
                <p className="mt-1 text-xs text-ink-muted">
                  เริ่มต้นแชร์เทคนิคที่คุณลองแล้วได้ผลให้เพื่อนสมาชิกนำไปเปรียบเทียบได้เลย
                </p>
                <Link href="/submit" className="tw-btn-primary mt-4 py-2 text-xs">
                  <PlusSquare className="h-4 w-4" strokeWidth={1.75} />
                  แชร์ทริกแรกของคุณ
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {myPosts.map((post) => {
                  const busy = activityBusyId === `post:${post.id}`;
                  const confirming = confirmDeletePostId === post.id;
                  return (
                    <div
                      key={post.id}
                      className="rounded-xl border border-border bg-surface-muted/35 p-4 text-xs"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/posts/${post.id}`}
                              className="text-sm font-bold text-ink hover:text-brand dark:hover:text-brand-light"
                            >
                              {post.title}
                            </Link>
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getPostStatusBadgeClass(post.status)}`}
                            >
                              {POST_STATUS_LABELS[post.status]}
                            </span>
                          </div>
                          <p className="text-ink-muted">
                            {post.categoryName} / {post.topicTitle} • {formatThaiDate(post.created_at)}
                          </p>
                          {post.summary && (
                            <p className="line-clamp-2 text-ink-secondary">{post.summary}</p>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {post.status !== "removed" && (
                            <Link
                              href={`/posts/${post.id}/edit`}
                              className="tw-btn-secondary px-3 py-1.5 text-xs"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              แก้ไข
                            </Link>
                          )}
                          {!confirming ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeletePostId(post.id)}
                              className="tw-btn-ghost px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              ลบ
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePostId(null)}
                                className="tw-btn-secondary px-2.5 py-1.5 text-[11px]"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteOwnPost(post.id)}
                                className="tw-btn-danger px-2.5 py-1.5 text-[11px]"
                              >
                                {busy ? "กำลังลบ..." : "ยืนยันลบ"}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {post.status !== "published" && post.moderation_note && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span>
                            <strong className="font-semibold">หมายเหตุผู้ดูแล:</strong>{" "}
                            {post.moderation_note}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === "reviews" ? (
            myReviews.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-8 text-center">
                <p className="text-sm font-semibold text-ink">คุณยังไม่เคยให้คะแนนรีวิวทริกใด</p>
                <p className="mt-1 text-xs text-ink-muted">
                  ลองนำทริกในหน้าสำรวจไปใช้จริง แล้วกลับมาให้คะแนนช่วยชุมชนคัดเลือกวิธีที่ดีที่สุด
                </p>
                <Link href="/" className="tw-btn-secondary mt-4 py-2 text-xs">
                  สำรวจทริกทั้งหมด
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {myReviews.map((rev) => {
                  const busy = activityBusyId === `review:${rev.id}`;
                  return (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-border bg-surface-muted/35 p-4 text-xs"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/posts/${rev.post_id}`}
                              className="text-sm font-bold text-ink hover:text-brand dark:hover:text-brand-light"
                            >
                              {rev.postTitle || "เปิดดูโพสต์ทริก"}
                            </Link>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                rev.tried_and_worked
                                  ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                                  : "bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200"
                              }`}
                            >
                              {rev.tried_and_worked ? (
                                <ThumbsUp className="h-3 w-3" strokeWidth={1.75} />
                              ) : (
                                <ThumbsDown className="h-3 w-3" strokeWidth={1.75} />
                              )}
                              {rev.tried_and_worked ? "ลองแล้วได้ผล" : "ลองแล้วไม่เหมาะ"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
                            <span className="inline-flex items-center gap-1.5">
                              ใช้ได้จริง:{" "}
                              <strong className="tabular-nums-mono text-ink">
                                {rev.practicality_score}/5
                              </strong>
                              <StarRatingDisplay value={rev.practicality_score} />
                            </span>
                            <span>
                              ทำตามง่าย:{" "}
                              <strong className="tabular-nums-mono text-ink">
                                {rev.ease_score}/5
                              </strong>
                            </span>
                            <span className="text-ink-muted">{formatThaiDate(rev.updated_at)}</span>
                          </div>

                          {rev.comment && (
                            <p className="line-clamp-2 text-ink-secondary">{rev.comment}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteOwnReview(rev.post_id, rev.id)}
                          className="tw-btn-ghost shrink-0 self-start px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {busy ? "กำลังลบ..." : "ลบรีวิว"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === "comments_notes" ? (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  ความคิดเห็นของฉัน ({myComments.length})
                </h3>
                {myComments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-xs text-ink-muted">
                    ยังไม่มีความคิดเห็นที่บันทึกไว้
                  </p>
                ) : (
                  myComments.map((comment) => {
                    const busy = activityBusyId === `comment:${comment.id}`;
                    return (
                      <div
                        key={comment.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/35 p-4 text-xs sm:flex-row sm:items-start"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/posts/${comment.post_id}`}
                              className="font-bold text-ink hover:text-brand dark:hover:text-brand-light"
                            >
                              {comment.postTitle || "เปิดดูโพสต์ทริก"}
                            </Link>
                            <span className="text-ink-muted">
                              {formatThaiDateTime(comment.created_at)}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap text-ink-secondary">{comment.body}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteOwnComment(comment.id)}
                          className="tw-btn-ghost shrink-0 self-start px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {busy ? "กำลังลบ..." : "ลบ"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-3 border-t border-border pt-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  หมายเหตุผู้เชี่ยวชาญของฉัน ({myExpertNotes.length})
                </h3>
                {myExpertNotes.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-xs text-ink-muted">
                    ยังไม่มีหมายเหตุผู้เชี่ยวชาญที่บันทึกไว้
                  </p>
                ) : (
                  myExpertNotes.map((note) => {
                    const busy = activityBusyId === `note:${note.id}`;
                    return (
                      <div
                        key={note.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/35 p-4 text-xs sm:flex-row sm:items-start"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-brand-border bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:text-brand-200">
                              {EXPERT_NOTE_TYPE_LABELS[note.note_type]}
                            </span>
                            <Link
                              href={`/posts/${note.post_id}`}
                              className="font-bold text-ink hover:text-brand dark:hover:text-brand-light"
                            >
                              {note.postTitle || "เปิดดูโพสต์ทริก"}
                            </Link>
                            <span className="text-ink-muted">
                              {formatThaiDateTime(note.created_at)}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap text-ink-secondary">{note.body}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteOwnExpertNote(note.id)}
                          className="tw-btn-ghost shrink-0 self-start px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {busy ? "กำลังลบ..." : "ลบ"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    หัวข้อเปรียบเทียบที่ฉันเสนอ ({myTopics.length})
                  </h3>
                  <Link
                    href="/topics"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-brand-light"
                  >
                    ดูหัวข้อทั้งหมด
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Link>
                </div>
                {myTopics.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-xs text-ink-muted">
                    คุณยังไม่เคยเสนอหัวข้อเปรียบเทียบใหม่
                  </p>
                ) : (
                  myTopics.map((topic) => (
                    <div
                      key={topic.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/35 p-4 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {topic.status === "approved" ? (
                            <Link
                              href={`/?topic=${encodeURIComponent(topic.slug)}`}
                              className="font-bold text-ink hover:text-brand dark:hover:text-brand-light"
                            >
                              {topic.title_th}
                            </Link>
                          ) : (
                            <span className="font-bold text-ink">{topic.title_th}</span>
                          )}
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getTopicStatusBadgeClass(topic.status)}`}
                          >
                            {TOPIC_STATUS_LABELS[topic.status]}
                          </span>
                        </div>
                        {topic.description && (
                          <p className="line-clamp-2 text-ink-secondary">{topic.description}</p>
                        )}
                      </div>
                      <span className="text-ink-muted">{formatThaiDate(topic.created_at)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3 border-t border-border pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    คำขอรับรองผู้เชี่ยวชาญ ({myApplications.length})
                  </h3>
                  <Link
                    href="/experts"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-brand-light"
                  >
                    จัดการคำขอและไฟล์หลักฐาน
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Link>
                </div>
                {myApplications.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-xs text-ink-muted">
                    คุณยังไม่เคยยื่นคำขอรับรองผู้เชี่ยวชาญ
                  </p>
                ) : (
                  myApplications.map((app) => {
                    const catName =
                      app.category?.name_th ??
                      categories.find((c) => c.id === app.category_id)?.name_th ??
                      "หมวดหมู่";
                    return (
                      <div
                        key={app.id}
                        className="space-y-2 rounded-xl border border-border bg-surface-muted/35 p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-ink">{app.headline}</p>
                            <p className="text-ink-muted">
                              {catName} • {formatThaiDate(app.created_at)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getAppStatusBadgeClass(app.status)}`}
                          >
                            {EXPERT_APPLICATION_STATUS_LABELS[app.status]}
                          </span>
                        </div>
                        {app.admin_note && (
                          <p className="rounded-lg bg-surface p-2.5 text-ink-secondary">
                            หมายเหตุจากผู้ตรวจ: {app.admin_note}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Edit Profile Form */}
      <form onSubmit={handleSave} className="tw-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">แก้ไขข้อมูลสาธารณะ</h2>
          {profileLoading && (
            <span className="text-xs text-ink-muted">กำลังโหลดข้อมูลโปรไฟล์...</span>
          )}
        </div>

        {profileLoadError && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{profileLoadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="tw-btn-secondary shrink-0 px-3 py-1.5 text-xs"
            >
              ลองโหลดใหม่
            </button>
          </div>
        )}

        {profileLoading ? (
          <div className="space-y-4" aria-busy="true" aria-label="กำลังโหลดข้อมูลโปรไฟล์">
            <div className="space-y-2">
              <div className="h-4 w-24 animate-pulse rounded bg-surface-muted" />
              <div className="h-10 w-full animate-pulse rounded-xl bg-surface-muted" />
            </div>
            <div className="space-y-2">
              <div className="h-4 w-36 animate-pulse rounded bg-surface-muted" />
              <div className="h-24 w-full animate-pulse rounded-xl bg-surface-muted" />
            </div>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="profile-display-name" className="tw-label">
                ชื่อแสดงผล
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                className="tw-input"
                disabled={!profileLoaded || saving || isRestricted}
                required
              />
              <p className="tw-helper">
                TrickWise จะไม่แสดงอีเมลของคุณในหน้าสาธารณะหรือ API สาธารณะ
              </p>
            </div>

            <div>
              <label htmlFor="profile-bio" className="tw-label">
                แนะนำตัวสั้นๆ (ไม่บังคับ)
              </label>
              <textarea
                id="profile-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="เล่าสั้นๆ เกี่ยวกับความสนใจหรือประสบการณ์ที่คุณถนัด"
                className="tw-input resize-y"
                disabled={!profileLoaded || saving || isRestricted}
              />
            </div>
          </>
        )}

        {saveError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{saveError}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{saveSuccess}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || profileLoading || !profileLoaded || isRestricted}
            className="tw-btn-primary"
          >
            {saving ? "กำลังบันทึก..." : "บันทึกโปรไฟล์"}
          </button>
        </div>
      </form>

      {/* PDPA Account Deletion Zone */}
      <div className="rounded-2xl border border-rose-300/80 bg-rose-50/60 p-6 dark:border-rose-500/40 dark:bg-rose-950/30">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
            strokeWidth={1.75}
          />
          <div className="space-y-2">
            <h2 className="text-base font-bold text-rose-950 dark:text-rose-100">
              สิทธิ์การลบข้อมูลส่วนบุคคล (PDPA)
            </h2>
            <p className="text-xs leading-relaxed text-rose-900/90 dark:text-rose-200/90">
              การลบบัญชีจะลบโปรไฟล์ รีวิว หมายเหตุผู้เชี่ยวชาญ คำขอรับรอง และไฟล์หลักฐานส่วนตัวในพื้นที่จัดเก็บ{" "}
              <code className="font-mono text-[11px]">expert-evidence</code>{" "}
              ของคุณอย่างถาวรและไม่สามารถกู้คืนได้ ทั้งนี้โพสต์สาธารณะ รูปภาพใน{" "}
              <code className="font-mono text-[11px]">post-images</code>{" "}
              และความคิดเห็นจะยังคงแสดงแบบไม่ระบุตัวตนในชื่อ{" "}
              <strong className="font-semibold">&ldquo;สมาชิกที่ลบบัญชีแล้ว&rdquo;</strong>{" "}
              เว้นแต่คุณจะลบออกเองทีละรายการก่อนลบบัญชี (ดูรายละเอียดเพิ่มเติมใน{" "}
              <Link
                href="/privacy"
                className="font-semibold underline underline-offset-2 hover:opacity-80"
              >
                ประกาศคุ้มครองข้อมูลส่วนบุคคล
              </Link>
              )
            </p>
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="tw-btn-danger mt-2 py-2 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              ลบบัญชีและข้อมูลส่วนตัว
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-card-hover">
            <h2 id="delete-account-title" className="text-lg font-bold text-ink">
              ยืนยันการลบบัญชีถาวร
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              การดำเนินการนี้ไม่สามารถย้อนกลับได้ กรุณาพิมพ์คำว่า{" "}
              <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-semibold text-rose-600 dark:text-rose-400">
                DELETE
              </code>{" "}
              เพื่อยืนยันการลบบัญชีและไฟล์หลักฐานส่วนตัวทั้งหมดใน{" "}
              <code className="font-mono text-[11px]">expert-evidence</code>
            </p>
            <div className="mt-3 rounded-xl border border-amber-300/80 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
              <strong className="font-semibold">หมายเหตุสำคัญ:</strong> โพสต์สาธารณะ รูปภาพที่อัปโหลดใน{" "}
              <code className="font-mono text-[11px]">post-images</code>{" "}
              และความคิดเห็นของคุณจะยังคงแสดงต่อไปโดยไม่ระบุตัวตนในชื่อ{" "}
              <strong className="font-semibold">&ldquo;สมาชิกที่ลบบัญชีแล้ว&rdquo;</strong>{" "}
              เว้นแต่คุณจะเข้าไปลบออกเองทีละรายการก่อนลบบัญชี
            </div>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="พิมพ์ DELETE"
              className="tw-input mt-4 font-mono"
            />
            {deleteError && (
              <p className="mt-2 text-xs text-rose-700 dark:text-rose-300">{deleteError}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setDeleteConfirmText("");
                  setDeleteError(null);
                }}
                className="tw-btn-secondary"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="tw-btn-danger"
              >
                {deleting ? "กำลังลบ..." : "ยืนยันลบบัญชีถาวร"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
