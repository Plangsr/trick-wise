"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flag,
  FlaskConical,
  Info,
  MessageSquare,
  Pencil,
  Send,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, formatPercent, formatScore, formatThaiDate, formatThaiDateTime } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import {
  DemoPostBadge,
  HiddenGemBadge,
  ResearchBadge,
  RoleBadge,
  StarRatingDisplay,
  StarRatingInput,
  VerifiedExpertBadge,
} from "@/app/components/Badges";
import { MarkdownLite } from "@/app/components/MarkdownLite";
import { ReportModal } from "@/app/components/ReportModal";
import { SafeImage } from "@/app/components/SafeImage";
import type { PostDetailPayload } from "@/app/components/types";
import { EXPERT_NOTE_TYPE_LABELS, REFERENCE_TYPE_LABELS } from "@/lib/constants";
import { isSafeImageDisplayUrl, normalizeDoiUrl, sanitizeHttpUrl } from "@/lib/url-safety";
import type {
  CommentRecord,
  ExpertNote,
  ExpertNoteType,
  PostReference,
  ReferenceType,
  ReportTargetType,
  ReviewRecord,
} from "@/types/domain";

const REF_TYPE_ORDER: ReferenceType[] = ["research", "book", "article", "experience"];

const EXPERT_NOTE_BADGE_STYLES: Record<ExpertNoteType, string> = {
  recommended:
    "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200",
  caution:
    "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200",
  citation_issue:
    "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200",
  context:
    "border-sky-300/80 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200",
};

interface PostDetailClientProps {
  postId: string;
}

export function PostDetailClient({ postId }: PostDetailClientProps) {
  const router = useRouter();
  const { user, nicheTags, settings, demoMode: shellDemoMode } = useAppShell();

  const [detail, setDetail] = useState<PostDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Lightbox state
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Report modal state
  const [reportTarget, setReportTarget] = useState<{
    type: ReportTargetType;
    id: string;
    label: string;
  } | null>(null);

  // Delete post confirm
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [postActionError, setPostActionError] = useState<string | null>(null);

  // Review form state
  const [practicality, setPracticality] = useState(4);
  const [ease, setEase] = useState(4);
  const [triedWorked, setTriedWorked] = useState(true);
  const [reviewNicheIds, setReviewNicheIds] = useState<string[]>([]);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Expert note form state
  const [noteType, setNoteType] = useState<ExpertNoteType>("recommended");
  const [noteBody, setNoteBody] = useState("");
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteSuccess, setNoteSuccess] = useState<string | null>(null);

  // Comment form state
  const [commentBody, setCommentBody] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiFetch<PostDetailPayload>(`/api/posts/${encodeURIComponent(postId)}`);
    if (!res.ok || !res.data) {
      setError(res.error || "ไม่พบโพสต์ทริกที่ต้องการ");
      setDetail(null);
      setLoading(false);
      return;
    }

    setDetail(res.data);
    if (res.data.myReview) {
      setPracticality(res.data.myReview.practicality_score);
      setEase(res.data.myReview.ease_score);
      setTriedWorked(res.data.myReview.tried_and_worked);
      setReviewNicheIds(res.data.myReview.reviewer_niche_tag_ids ?? []);
      setReviewComment(res.data.myReview.comment ?? "");
    } else {
      setPracticality(4);
      setEase(4);
      setTriedWorked(true);
      setReviewNicheIds([]);
      setReviewComment("");
    }
    setLoading(false);
    // Re-run when auth user changes so myReview / edit permissions stay aligned
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, user?.id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIndex === null || !detail) return;
    const total = detail.post.images.length;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowRight") setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % total));
      if (e.key === "ArrowLeft") setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + total) % total));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, detail]);

  const groupedReferences = useMemo(() => {
    const groups = new Map<ReferenceType, PostReference[]>();
    if (!detail) return groups;
    for (const ref of detail.post.references) {
      const list = groups.get(ref.ref_type) ?? [];
      list.push(ref);
      groups.set(ref.ref_type, list);
    }
    return groups;
  }, [detail]);

  const nicheLabelBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const tag of nicheTags) {
      map.set(tag.slug, tag.label_th);
    }
    return map;
  }, [nicheTags]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-5 w-48 animate-pulse rounded bg-surface-muted" />
        <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl bg-surface-muted lg:col-span-8" />
          <div className="h-80 animate-pulse rounded-2xl bg-surface-muted lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="tw-card p-8">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" strokeWidth={1.75} />
          <h1 className="mt-4 text-xl font-bold text-ink">ไม่พบโพสต์ทริกนี้</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            {error || "โพสต์อาจถูกลบหรือซ่อนชั่วคราว"}
          </p>
          <Link href="/" className="tw-btn-primary mt-6">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            กลับหน้าสำรวจและอันดับ
          </Link>
        </div>
      </div>
    );
  }

  const { post, reviews, comments, expertNotes, myReview } = detail;
  const { metrics } = post;
  const isDemoEnv = detail.demoMode || shellDemoMode;
  const displayImages = post.images.filter((img) =>
    isSafeImageDisplayUrl(img.url ?? img.storage_path, { allowAnyHttps: false }),
  );
  const isOwner = Boolean(user && post.author?.id && post.author.id === user.id);
  const isStaff = Boolean(user && (user.role === "admin" || user.role === "sub_admin"));
  const canEditPost = Boolean(isOwner && post.status !== "removed" && !isDemoEnv);
  const canDeletePost = Boolean(isOwner || isStaff);
  const canWriteExpertNote = Boolean(
    user && (user.role === "admin" || user.expertCategoryIds.includes(post.category_id)),
  );

  const toggleReviewNicheTag = (tagId: string) => {
    setReviewNicheIds((prev) => {
      if (prev.includes(tagId)) return prev.filter((id) => id !== tagId);
      if (prev.length >= 5) return prev;
      return [...prev, tagId];
    });
  };

  const handleSaveReview = async (e: FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    setReviewMessage(null);
    setReviewSubmitting(true);
    const res = await apiFetch<{ review: ReviewRecord }>(
      `/api/posts/${encodeURIComponent(post.id)}/reviews`,
      {
        method: "POST",
        body: JSON.stringify({
          practicality_score: practicality,
          ease_score: ease,
          tried_and_worked: triedWorked,
          reviewer_niche_tag_ids: reviewNicheIds,
          comment: reviewComment.trim(),
        }),
      },
    );
    setReviewSubmitting(false);

    if (!res.ok) {
      setReviewError(res.error || "ไม่สามารถบันทึกรีวิวได้");
      return;
    }

    setReviewMessage(myReview ? "อัปเดตรีวิวของคุณเรียบร้อยแล้ว" : "บันทึกรีวิวเรียบร้อยแล้ว");
    await loadDetail();
  };

  const handleDeleteReview = async () => {
    setReviewError(null);
    setReviewMessage(null);
    setReviewSubmitting(true);
    const res = await apiFetch(`/api/posts/${encodeURIComponent(post.id)}/reviews`, {
      method: "DELETE",
    });
    setReviewSubmitting(false);

    if (!res.ok) {
      setReviewError(res.error || "ไม่สามารถลบรีวิวได้");
      return;
    }

    setReviewComment("");
    setReviewNicheIds([]);
    setPracticality(4);
    setEase(4);
    setTriedWorked(true);
    setReviewMessage("ลบรีวิวของคุณแล้ว");
    await loadDetail();
  };

  const handleAddExpertNote = async (e: FormEvent) => {
    e.preventDefault();
    setNoteError(null);
    setNoteSuccess(null);
    if (noteBody.trim().length < 10) {
      setNoteError("หมายเหตุผู้เชี่ยวชาญต้องมีอย่างน้อย 10 ตัวอักษร");
      return;
    }

    setNoteSubmitting(true);
    const res = await apiFetch<{ note: ExpertNote }>(
      `/api/posts/${encodeURIComponent(post.id)}/expert-notes`,
      {
        method: "POST",
        body: JSON.stringify({
          note_type: noteType,
          body: noteBody.trim(),
        }),
      },
    );
    setNoteSubmitting(false);

    if (!res.ok) {
      setNoteError(res.error || "ไม่สามารถบันทึกหมายเหตุได้");
      return;
    }

    setNoteBody("");
    setNoteSuccess("เพิ่มหมายเหตุผู้เชี่ยวชาญเรียบร้อยแล้ว");
    await loadDetail();
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    setCommentError(null);
    if (!commentBody.trim()) {
      setCommentError("กรุณาพิมพ์ข้อความความคิดเห็น");
      return;
    }

    setCommentSubmitting(true);
    const res = await apiFetch<{ comment: CommentRecord }>(
      `/api/posts/${encodeURIComponent(post.id)}/comments`,
      {
        method: "POST",
        body: JSON.stringify({
          body: commentBody.trim(),
          parent_id: null,
        }),
      },
    );
    setCommentSubmitting(false);

    if (!res.ok) {
      setCommentError(res.error || "ไม่สามารถส่งความคิดเห็นได้");
      return;
    }

    setCommentBody("");
    await loadDetail();
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    const res = await apiFetch(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: "DELETE",
    });
    setDeletingCommentId(null);
    if (res.ok) {
      await loadDetail();
    } else {
      setCommentError(res.error || "ไม่สามารถลบความคิดเห็นได้");
    }
  };

  const handleDeleteExpertNote = async (noteId: string) => {
    setNoteError(null);
    setNoteSuccess(null);
    setDeletingNoteId(noteId);
    const res = await apiFetch(`/api/expert-notes/${encodeURIComponent(noteId)}`, {
      method: "DELETE",
    });
    setDeletingNoteId(null);
    if (res.ok) {
      setNoteSuccess("ลบหมายเหตุผู้เชี่ยวชาญเรียบร้อยแล้ว");
      await loadDetail();
    } else {
      setNoteError(res.error || "ไม่สามารถลบหมายเหตุได้");
    }
  };

  const handleStaffDeleteReview = async (reviewId: string) => {
    setReviewError(null);
    setReviewMessage(null);
    setDeletingReviewId(reviewId);
    const res = await apiFetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
      method: "DELETE",
    });
    setDeletingReviewId(null);
    if (res.ok) {
      setReviewMessage("ลบรีวิวที่ผิดกติกาเรียบร้อยแล้ว");
      await loadDetail();
    } else {
      setReviewError(res.error || "ไม่สามารถลบรีวิวได้");
    }
  };

  const handleDeletePost = async () => {
    setDeletingPost(true);
    setPostActionError(null);
    const res = await apiFetch(`/api/posts/${encodeURIComponent(post.id)}`, {
      method: "DELETE",
    });
    setDeletingPost(false);
    if (!res.ok) {
      setPostActionError(res.error || "ไม่สามารถลบโพสต์ได้");
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6">
      {/* Breadcrumbs */}
      <nav aria-label="เส้นทางนำทาง" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          หน้าสำรวจ
        </Link>
        <span>/</span>
        <Link
          href={`/?category=${encodeURIComponent(post.categorySlug)}`}
          className="hover:text-ink"
        >
          {post.categoryName}
        </Link>
        <span>/</span>
        <Link
          href={`/?topic=${encodeURIComponent(post.topicSlug)}`}
          className="hover:text-ink"
        >
          {post.topicTitle}
        </Link>
      </nav>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Editorial Post Column */}
        <div className="space-y-6 lg:col-span-8">
          {post.status !== "published" && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div className="space-y-1">
                <p className="font-semibold">
                  {post.status === "hidden"
                    ? "โพสต์นี้ถูกซ่อนชั่วคราวโดยผู้ดูแลระบบ (แสดงเฉพาะเจ้าของและทีมผู้ดูแล)"
                    : "โพสต์นี้ถูกลบออกจากการเผยแพร่สาธารณะ"}
                </p>
                {post.moderation_note && (
                  <p className="text-amber-900/90 dark:text-amber-200/90">
                    หมายเหตุ: {post.moderation_note}
                  </p>
                )}
              </div>
            </div>
          )}

          <article className="tw-card overflow-hidden p-5 sm:p-8">
            {/* Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="tw-pill border-brand-border bg-brand-soft text-brand-800 dark:text-brand-200">
                {post.categoryName}
              </span>
              <span className="tw-pill bg-surface-muted">{post.topicTitle}</span>
              {post.is_demo && <DemoPostBadge />}
              {metrics.isHiddenGem && <HiddenGemBadge />}
              <ResearchBadge
                hasResearch={metrics.hasResearch}
                referenceCount={metrics.referenceCount}
              />
            </div>

            <h1 className="mt-4 text-2xl font-bold leading-tight text-ink sm:text-3xl">
              {post.title}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              {post.summary}
            </p>

            {/* Author & Actions Row */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-border py-3.5">
              <div className="flex flex-wrap items-center gap-2.5 text-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-bold text-brand-800 dark:text-brand-200">
                  {post.author?.avatar_url ? (
                    <SafeImage
                      src={post.author.avatar_url}
                      alt={post.author.display_name}
                      className="h-full w-full object-cover"
                      fallbackClassName="flex h-full w-full items-center justify-center text-brand"
                    />
                  ) : post.author?.display_name ? (
                    post.author.display_name.slice(0, 1).toUpperCase()
                  ) : post.is_demo ? (
                    "T"
                  ) : (
                    "?"
                  )}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">
                      {post.author?.display_name ??
                        (post.is_demo ? "ทีมตัวอย่าง TrickWise" : "สมาชิกที่ลบบัญชีแล้ว")}
                    </span>
                    {post.author && <RoleBadge role={post.author.role} />}
                  </div>
                  <p className="text-xs text-ink-muted">
                    เผยแพร่เมื่อ {formatThaiDate(post.created_at)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canEditPost && (
                  <Link
                    href={`/posts/${post.id}/edit`}
                    className="tw-btn-ghost text-xs text-brand hover:bg-brand-soft dark:text-brand-light"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                    แก้ไขโพสต์
                  </Link>
                )}
                {!isDemoEnv && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        type: "post",
                        id: post.id,
                        label: post.title,
                      })
                    }
                    className="tw-btn-ghost text-xs text-ink-muted hover:text-rose-700 dark:hover:text-rose-300"
                  >
                    <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                    รายงาน
                  </button>
                )}
                {canDeletePost && !confirmDeletePost && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePost(true)}
                    className="tw-btn-ghost text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    ลบโพสต์
                  </button>
                )}
              </div>
            </div>

            {confirmDeletePost && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/80 bg-rose-50 p-3.5 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
                <span className="font-medium">ยืนยันการลบโพสต์ทริกนี้ถาวรหรือไม่?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePost(false)}
                    className="tw-btn-secondary py-1.5 text-xs"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={deletingPost}
                    onClick={handleDeletePost}
                    className="tw-btn-danger py-1.5 text-xs"
                  >
                    {deletingPost ? "กำลังลบ..." : "ยืนยันลบโพสต์"}
                  </button>
                </div>
              </div>
            )}

            {postActionError && (
              <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">{postActionError}</p>
            )}

            {/* Multi-Image Gallery */}
            {displayImages.length > 0 && (
              <div className="mt-6">
                <div
                  className={`grid gap-2.5 ${
                    displayImages.length === 1
                      ? "grid-cols-1"
                      : "grid-cols-2"
                  }`}
                >
                  {displayImages.map((img, index) => {
                    const imgSrc = img.url ?? img.storage_path;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setLightboxIndex(index)}
                        className={`group relative overflow-hidden rounded-xl border border-border bg-surface-muted focus-visible:outline-offset-2 ${
                          displayImages.length === 3 && index === 0 ? "col-span-2" : ""
                        }`}
                      >
                        <div className={displayImages.length === 1 ? "aspect-[16/9]" : "aspect-[4/3]"}>
                          <SafeImage
                            src={imgSrc}
                            alt={img.alt_text || `${post.title} รูปที่ ${index + 1}`}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </div>
                        {img.alt_text && (
                          <span className="absolute bottom-2 left-2 max-w-[90%] truncate rounded-lg bg-slate-950/65 px-2.5 py-1 text-[11px] text-white">
                            {img.alt_text}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Steps (Safe MarkdownLite) */}
            <section className="mt-7 space-y-3">
              <h2 className="text-lg font-bold text-ink">ขั้นตอนวิธีทำ</h2>
              <MarkdownLite content={post.steps_markdown} />
            </section>

            {/* Best For & Limitations */}
            {(post.best_for || post.limitations) && (
              <div className="mt-7 grid gap-4 sm:grid-cols-2">
                {post.best_for && (
                  <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-950/40">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      เหมาะกับใคร
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
                      {post.best_for}
                    </p>
                  </div>
                )}
                {post.limitations && (
                  <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-950/40">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      ข้อจำกัดที่ควรรู้
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                      {post.limitations}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Niche Tags */}
            {post.nicheTags.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <span className="text-xs font-medium text-ink-muted">กลุ่มที่เหมาะ:</span>
                {post.nicheTags.map((tag) => (
                  <Link
                    key={tag.id}
                    href={`/?niche=${encodeURIComponent(tag.slug)}`}
                    className="rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-ink-secondary hover:border-brand-border hover:text-ink"
                  >
                    #{tag.label_th}
                  </Link>
                ))}
              </div>
            )}
          </article>

          {/* Structured References & Research Panel */}
          <section className="tw-card p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
                  <FlaskConical className="h-5 w-5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  แหล่งอ้างอิงและงานวิจัย ({post.references.length})
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  การแนบแหล่งอ้างอิงช่วยให้ตรวจสอบที่มาได้ง่ายขึ้น แต่ไม่เพิ่มคะแนนรีวิวอัตโนมัติ
                </p>
              </div>
            </div>

            {post.references.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-sm text-ink-muted">
                โพสต์นี้ยังไม่ได้แนบงานวิจัยหรือแหล่งอ้างอิงเพิ่มเติม
              </p>
            ) : (
              <div className="mt-5 space-y-5">
                {REF_TYPE_ORDER.map((type) => {
                  const list = groupedReferences.get(type);
                  if (!list || list.length === 0) return null;
                  return (
                    <div key={type} className="space-y-2.5">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {REFERENCE_TYPE_LABELS[type]} ({list.length})
                      </h3>
                      <div className="space-y-2.5">
                        {list.map((ref) => {
                          const safeUrl = sanitizeHttpUrl(ref.url);
                          const doiInfo = normalizeDoiUrl(ref.doi);
                          const targetHref = safeUrl ?? doiInfo?.url ?? null;
                          return (
                            <div
                              key={ref.id}
                              className="rounded-xl border border-border bg-surface-muted/40 p-4 text-sm"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="font-semibold text-ink">{ref.title}</p>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {targetHref && (
                                    <a
                                      href={targetHref}
                                      target="_blank"
                                      rel="noopener noreferrer nofollow"
                                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-sky-300/80 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200"
                                    >
                                      เปิดแหล่งอ้างอิง
                                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                                    </a>
                                  )}
                                  {!isDemoEnv && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReportTarget({
                                          type: "reference",
                                          id: ref.id,
                                          label: ref.title,
                                        })
                                      }
                                      aria-label={`รายงานแหล่งอ้างอิง ${ref.title}`}
                                      className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-rose-600"
                                    >
                                      <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="mt-1 text-xs text-ink-secondary">
                                {[
                                  ref.authors,
                                  ref.publication_year ? `(${ref.publication_year})` : null,
                                  ref.source_name,
                                ]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </p>
                              {doiInfo && (
                                <p className="tabular-nums-mono mt-1 text-[11px] text-ink-muted">
                                  DOI: {doiInfo.doi}
                                </p>
                              )}
                              {ref.notes && (
                                <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                                  {ref.notes}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Expert Advisory Notes Panel */}
          <section className="tw-card p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
                  <BadgeCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                  หมายเหตุจากผู้เชี่ยวชาญ ({expertNotes.length})
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  บันทึกข้อสังเกต ข้อควรระวัง หรือประเด็นอ้างอิงโดยผู้เชี่ยวชาญที่ผ่านการรับรองในหมวด{post.categoryName}
                </p>
              </div>
            </div>

            {expertNotes.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-sm text-ink-muted">
                ยังไม่มีหมายเหตุเพิ่มเติมจากผู้เชี่ยวชาญในหมวดนี้
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {expertNotes.map((note) => {
                  const canDeleteNote = Boolean(
                    user && (note.expert_id === user.id || isStaff),
                  );
                  return (
                    <div
                      key={note.id}
                      className="rounded-xl border border-border bg-surface-muted/40 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200">
                            {note.expert?.avatar_url ? (
                              <SafeImage
                                src={note.expert.avatar_url}
                                alt={note.expert.display_name}
                                className="h-full w-full object-cover"
                                fallbackClassName="flex h-full w-full items-center justify-center"
                              />
                            ) : (
                              (note.expert?.display_name ?? "E").slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${EXPERT_NOTE_BADGE_STYLES[note.note_type]}`}
                          >
                            {EXPERT_NOTE_TYPE_LABELS[note.note_type]}
                          </span>
                          <span className="text-xs font-semibold text-ink">
                            {note.expert?.display_name ?? "ผู้เชี่ยวชาญ"}
                          </span>
                          <VerifiedExpertBadge compact />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-ink-muted">
                            {formatThaiDateTime(note.created_at)}
                          </span>
                          {canDeleteNote && (
                            <button
                              type="button"
                              disabled={deletingNoteId === note.id}
                              onClick={() => handleDeleteExpertNote(note.id)}
                              aria-label="ลบหมายเหตุผู้เชี่ยวชาญ"
                              className="rounded-lg p-1 text-ink-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                        {note.body}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {canWriteExpertNote && !isDemoEnv && (
              <form
                onSubmit={handleAddExpertNote}
                className="mt-5 space-y-3 rounded-xl border border-brand-border bg-brand-soft/60 p-4"
              >
                <p className="text-xs font-semibold text-brand-900 dark:text-brand-100">
                  เพิ่มหมายเหตุในฐานะผู้เชี่ยวชาญรับรอง / Admin
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as ExpertNoteType)}
                    aria-label="ประเภทหมายเหตุผู้เชี่ยวชาญ"
                    className="tw-input"
                  >
                    {(Object.keys(EXPERT_NOTE_TYPE_LABELS) as ExpertNoteType[]).map((key) => (
                      <option key={key} value={key}>
                        {EXPERT_NOTE_TYPE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="ระบุคำแนะนำ ข้อควรระวัง หรือประเด็นที่ควรตรวจสอบจากแหล่งอ้างอิง..."
                  className="tw-input resize-y"
                />
                {noteError && <p className="text-xs text-rose-700 dark:text-rose-300">{noteError}</p>}
                {noteSuccess && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">{noteSuccess}</p>
                )}
                <button type="submit" disabled={noteSubmitting} className="tw-btn-primary">
                  {noteSubmitting ? "กำลังบันทึก..." : "บันทึกหมายเหตุผู้เชี่ยวชาญ"}
                </button>
              </form>
            )}
          </section>

          {/* Reviews List */}
          <section className="tw-card p-5 sm:p-7">
            <h2 className="text-lg font-bold text-ink">
              รีวิวจากคนที่ลองใช้จริง ({reviews.length})
            </h2>
            {post.is_demo && reviews.length === 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                คะแนนด้านขวาเป็นสถิติตัวอย่างเริ่มต้นสำหรับสาธิตการจัดอันดับ ยังไม่มีรีวิวรายบุคคลจากสมาชิกจริง
              </p>
            )}
            {reviews.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-sm text-ink-muted">
                ยังไม่มีรีวิวจากสมาชิก เป็นคนแรกที่ลองทำตามแล้วมาแบ่งปันผลลัพธ์ด้านขวาได้เลย
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-border bg-surface-muted/35 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-[10px] font-bold text-brand-800 dark:text-brand-200">
                          {rev.author?.avatar_url ? (
                            <SafeImage
                              src={rev.author.avatar_url}
                              alt={rev.author.display_name}
                              className="h-full w-full object-cover"
                              fallbackClassName="flex h-full w-full items-center justify-center"
                            />
                          ) : (
                            (rev.author?.display_name ?? "U").slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <span className="text-sm font-semibold text-ink">
                          {rev.author?.display_name ?? "สมาชิก TrickWise"}
                        </span>
                        {rev.is_domain_expert && (
                          <VerifiedExpertBadge categoryName={post.categoryName} compact />
                        )}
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
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-ink-muted">
                          {formatThaiDate(rev.updated_at)}
                        </span>
                        {isStaff && user && rev.user_id !== user.id && (
                          <button
                            type="button"
                            disabled={deletingReviewId === rev.id}
                            onClick={() => handleStaffDeleteReview(rev.id)}
                            aria-label="ลบรีวิวนี้ (ผู้ดูแลระบบ)"
                            className="rounded-lg p-1 text-ink-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                        {!isDemoEnv && (
                          <button
                            type="button"
                            onClick={() =>
                              setReportTarget({
                                type: "review",
                                id: rev.id,
                                label: `รีวิวของ ${rev.author?.display_name ?? "สมาชิก"}`,
                              })
                            }
                            aria-label="รายงานรีวิวนี้"
                            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-rose-600"
                          >
                            <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        ใช้ได้จริง:{" "}
                        <strong className="tabular-nums-mono font-semibold text-ink">
                          {rev.practicality_score}/5
                        </strong>
                        <StarRatingDisplay value={rev.practicality_score} />
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        ทำตามง่าย:{" "}
                        <strong className="tabular-nums-mono font-semibold text-ink">
                          {rev.ease_score}/5
                        </strong>
                      </span>
                    </div>

                    {rev.comment && (
                      <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                        {rev.comment}
                      </p>
                    )}

                    {rev.reviewer_niche_tag_ids?.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {rev.reviewer_niche_tag_ids.map((tagId) => {
                          const tag = nicheTags.find((t) => t.id === tagId);
                          if (!tag) return null;
                          return (
                            <span
                              key={tagId}
                              className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-ink-muted border border-border"
                            >
                              ผู้รีวิว: {tag.label_th}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Flat Q&A Comments Section */}
          <section className="tw-card p-5 sm:p-7">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
              <MessageSquare className="h-5 w-5 text-brand dark:text-brand-light" strokeWidth={1.75} />
              ถาม-ตอบ / แลกเปลี่ยนประสบการณ์ ({comments.length})
            </h2>

            <div className="mt-4 space-y-3">
              {comments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-4 text-sm text-ink-muted">
                  ยังไม่มีคำถามหรือความคิดเห็น
                </p>
              ) : (
                comments.map((comment) => {
                  const canDelete = Boolean(
                    user &&
                      (comment.user_id === user.id ||
                        user.role === "admin" ||
                        user.role === "sub_admin"),
                  );
                  return (
                    <div
                      key={comment.id}
                      className="rounded-xl border border-border bg-surface-muted/35 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-[10px] font-bold text-brand-800 dark:text-brand-200">
                            {comment.author?.avatar_url ? (
                              <SafeImage
                                src={comment.author.avatar_url}
                                alt={comment.author.display_name}
                                className="h-full w-full object-cover"
                                fallbackClassName="flex h-full w-full items-center justify-center"
                              />
                            ) : comment.author?.display_name ? (
                              comment.author.display_name.slice(0, 1).toUpperCase()
                            ) : (
                              "?"
                            )}
                          </span>
                          <span className="text-sm font-semibold text-ink">
                            {comment.author?.display_name ?? "สมาชิกที่ลบบัญชีแล้ว"}
                          </span>
                          {comment.author && <RoleBadge role={comment.author.role} />}
                          <span className="text-[11px] text-ink-muted">
                            {formatThaiDateTime(comment.created_at)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {canDelete && (
                            <button
                              type="button"
                              disabled={deletingCommentId === comment.id}
                              onClick={() => handleDeleteComment(comment.id)}
                              aria-label="ลบความคิดเห็น"
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                          {!isDemoEnv && (
                            <button
                              type="button"
                              onClick={() =>
                                setReportTarget({
                                  type: "comment",
                                  id: comment.id,
                                  label: `ความคิดเห็นของ ${comment.author?.display_name ?? "สมาชิกที่ลบบัญชีแล้ว"}`,
                                })
                              }
                              aria-label="รายงานความคิดเห็น"
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-rose-600"
                            >
                              <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                        {comment.body}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {isDemoEnv ? (
              <p className="mt-4 text-xs text-ink-muted">
                ระบบแสดงความคิดเห็นเปิดใช้งานเมื่อเชื่อมต่อฐานข้อมูล Supabase แล้ว
              </p>
            ) : !settings.allow_comments && user?.role !== "admin" ? (
              <p className="mt-4 text-xs text-ink-muted">ขณะนี้ปิดรับความคิดเห็นชั่วคราว</p>
            ) : user ? (
              <form onSubmit={handleAddComment} className="mt-5 space-y-3">
                <textarea
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="ถามรายละเอียดเพิ่มเติม หรือแชร์วิธีประยุกต์ใช้ในแบบของคุณ..."
                  className="tw-input resize-y"
                />
                {commentError && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">{commentError}</p>
                )}
                <div className="flex justify-end">
                  <button type="submit" disabled={commentSubmitting} className="tw-btn-primary">
                    <Send className="h-4 w-4" strokeWidth={1.75} />
                    {commentSubmitting ? "กำลังส่ง..." : "ส่งความคิดเห็น"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 p-4 text-sm">
                <span className="text-ink-secondary">เข้าสู่ระบบเพื่อร่วมถาม-ตอบกับสมาชิก</span>
                <Link
                  href={`/auth/login?next=${encodeURIComponent(`/posts/${post.id}`)}`}
                  className="tw-btn-secondary py-2"
                >
                  เข้าสู่ระบบ
                </Link>
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Column: Metrics Comparison + Rating Widget */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Transparent Metrics Comparison Card */}
          <div className="tw-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-ink">สรุปคะแนนเปรียบเทียบ</h2>
            <p className="mt-1 text-xs text-ink-muted">
              แสดงทุกมิติแยกกันอย่างโปร่งใส ไม่รวมคะแนนอ้างอิงปนกับคะแนนรีวิว
            </p>

            <div className="mt-4 space-y-3">
              <div className="rounded-xl border border-brand-border bg-brand-soft p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-brand-900 dark:text-brand-100">
                    คะแนนเสียงส่วนมาก (Bayesian)
                  </span>
                  <span className="tabular-nums-mono text-lg font-bold text-brand-800 dark:text-brand-200">
                    {metrics.reviewCount > 0 ? formatScore(metrics.bayesianScore, 2) : "—"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  เฉลี่ยถ่วงน้ำหนัก: ใช้ได้จริง {formatScore(metrics.avgPracticality)} / ทำตามง่าย{" "}
                  {formatScore(metrics.avgEase)} ({metrics.reviewCount} รีวิว)
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface-muted/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-secondary">
                    อัตราได้ผลจริง (Wilson LB)
                  </span>
                  <span className="tabular-nums-mono text-base font-bold text-emerald-700 dark:text-emerald-300">
                    {metrics.reviewCount > 0 ? formatPercent(metrics.workedRate) : "—"}
                  </span>
                </div>
                <p className="tabular-nums-mono mt-1 text-[11px] text-ink-muted">
                  Wilson Lower Bound: {formatPercent(metrics.wilsonLowerBound)} ({metrics.workedCount}/{metrics.reviewCount})
                </p>
              </div>

              <div className="rounded-xl border border-sky-200/90 bg-sky-50/70 p-3.5 dark:border-sky-500/30 dark:bg-sky-950/40">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-900 dark:text-sky-200">
                    <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    มุมมองผู้เชี่ยวชาญ
                  </span>
                  <span className="tabular-nums-mono text-base font-bold text-sky-900 dark:text-sky-200">
                    {metrics.expertReviewCount > 0 && metrics.expertAvgPracticality !== null
                      ? formatScore(metrics.expertAvgPracticality)
                      : "—"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-sky-900/80 dark:text-sky-200/80">
                  {metrics.expertReviewCount > 0
                    ? `จากผู้เชี่ยวชาญรับรอง ${metrics.expertReviewCount} คน`
                    : "ยังไม่มีคะแนนจากผู้เชี่ยวชาญรับรอง"}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface-muted/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-secondary">แหล่งอ้างอิง</span>
                  <span className="tabular-nums-mono text-sm font-bold text-ink">
                    งานวิจัย {metrics.researchReferenceCount} / ทั้งหมด {metrics.referenceCount}
                  </span>
                </div>
                <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-ink-muted">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
                  การแนบแหล่งอ้างอิงไม่เพิ่มคะแนนรีวิวอัตโนมัติ
                </p>
              </div>
            </div>

            {metrics.nicheBreakdown.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
                  ผลลัพธ์แยกตามกลุ่มผู้ใช้
                </h3>
                <div className="mt-2.5 space-y-2">
                  {metrics.nicheBreakdown.map((item) => (
                    <div
                      key={item.nicheTagSlug}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-ink">
                        {nicheLabelBySlug.get(item.nicheTagSlug) ?? item.nicheTagSlug}
                      </span>
                      <span className="tabular-nums-mono text-ink-secondary">
                        {formatScore(item.avgPracticality)} • {formatPercent(item.workedRate)} ({item.reviewCount})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Multi-Criteria Rating Widget */}
          <div className="tw-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-ink">
              {myReview ? "แก้ไขรีวิวของคุณ" : "ให้คะแนนหลังลองใช้"}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              เลือกบริบทที่ตรงกับตัวคุณเพื่อให้ระบบจัดอันดับเฉพาะกลุ่มได้อย่างแม่นยำ
            </p>

            {isDemoEnv ? (
              <div className="mt-4 rounded-xl border border-amber-300/80 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200">
                โหมดสาธิต UI — ระบบให้คะแนนจริงเปิดใช้งานเมื่อเชื่อมต่อฐานข้อมูล Supabase แล้ว
              </div>
            ) : !user ? (
              <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface-muted/50 p-4 text-center">
                <p className="text-xs text-ink-secondary">
                  เข้าสู่ระบบเพื่อบันทึกคะแนน รีวิว และช่วยจัดอันดับให้เพื่อนๆ
                </p>
                <Link
                  href={`/auth/login?next=${encodeURIComponent(`/posts/${post.id}`)}`}
                  className="tw-btn-primary w-full"
                >
                  เข้าสู่ระบบเพื่อรีวิว
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSaveReview} className="mt-4 space-y-4">
                <StarRatingInput
                  label="ใช้ได้จริง"
                  value={practicality}
                  onChange={setPracticality}
                  idPrefix="practicality"
                />
                <StarRatingInput
                  label="ทำตามง่าย"
                  value={ease}
                  onChange={setEase}
                  idPrefix="ease"
                />

                <div className="space-y-1.5">
                  <span className="text-sm font-medium text-ink">ลองใช้แล้วเป็นอย่างไร?</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={triedWorked}
                      onClick={() => setTriedWorked(true)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        triedWorked
                          ? "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "border-border bg-surface text-ink-secondary hover:bg-surface-muted"
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ได้ผลจริง
                    </button>
                    <button
                      type="button"
                      aria-pressed={!triedWorked}
                      onClick={() => setTriedWorked(false)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        !triedWorked
                          ? "border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
                          : "border-border bg-surface text-ink-secondary hover:bg-surface-muted"
                      }`}
                    >
                      <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ไม่ได้ผล
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-ink">
                    บริบทของคุณ (เลือกได้สูงสุด 5 แท็ก)
                  </span>
                  <p className="text-[11px] text-ink-muted">
                    ข้อมูลนี้ช่วยจัดอันดับเฉพาะกลุ่มโดยอัตโนมัติ
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {nicheTags
                      .filter((t) => t.is_active)
                      .map((tag) => {
                        const selected = reviewNicheIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggleReviewNicheTag(tag.id)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              selected
                                ? "border-brand bg-brand-soft text-brand-900 dark:border-brand-light dark:text-brand-100"
                                : "border-border bg-surface text-ink-secondary hover:border-border-strong"
                            }`}
                          >
                            {tag.label_th}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div>
                  <label htmlFor="review-comment" className="tw-label text-xs">
                    บันทึกประสบการณ์ (ไม่บังคับ)
                  </label>
                  <textarea
                    id="review-comment"
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    rows={3}
                    maxLength={1500}
                    placeholder="จุดที่เวิร์ก หรือสิ่งที่ต้องปรับให้เข้ากับตัวเอง..."
                    className="tw-input resize-y text-xs"
                  />
                </div>

                {reviewError && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">{reviewError}</p>
                )}
                {reviewMessage && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">{reviewMessage}</p>
                )}

                <div className="flex flex-col gap-2">
                  <button type="submit" disabled={reviewSubmitting} className="tw-btn-primary w-full">
                    {reviewSubmitting
                      ? "กำลังบันทึก..."
                      : myReview
                        ? "อัปเดตรีวิว"
                        : "บันทึกรีวิว"}
                  </button>
                  {myReview && (
                    <button
                      type="button"
                      disabled={reviewSubmitting}
                      onClick={handleDeleteReview}
                      className="tw-btn-ghost w-full text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      ลบรีวิวของฉัน
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Interactive Image Lightbox */}
      {lightboxIndex !== null && displayImages[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ดูรูปภาพขนาดใหญ่"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxIndex(null);
          }}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="ปิดภาพขยาย"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>

          {displayImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? null : (prev - 1 + displayImages.length) % displayImages.length,
                  )
                }
                aria-label="รูปก่อนหน้า"
                className="absolute left-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? null : (prev + 1) % displayImages.length,
                  )
                }
                aria-label="รูปถัดไป"
                className="absolute right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </>
          )}

          <div className="max-h-[85vh] max-w-4xl overflow-hidden rounded-2xl bg-slate-900">
            <SafeImage
              src={displayImages[lightboxIndex]?.url ?? displayImages[lightboxIndex]?.storage_path}
              alt={displayImages[lightboxIndex]?.alt_text || post.title}
              className="max-h-[78vh] w-auto object-contain"
            />
            {displayImages[lightboxIndex]?.alt_text && (
              <p className="px-4 py-3 text-center text-xs text-slate-200">
                {displayImages[lightboxIndex]?.alt_text}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <ReportModal
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          targetType={reportTarget.type}
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
        />
      )}
    </div>
  );
}
