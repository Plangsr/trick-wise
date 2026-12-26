"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Eye,
  ImagePlus,
  Info,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { MarkdownLite } from "@/app/components/MarkdownLite";
import { ProposeTopicModal } from "@/app/components/ProposeTopicModal";
import { SafeImage } from "@/app/components/SafeImage";
import type { PostDetailPayload } from "@/app/components/types";
import { APP_LIMITS, REFERENCE_TYPE_LABELS } from "@/lib/constants";
import type { PostRecord, ReferenceType } from "@/types/domain";

interface UploadedImageDraft {
  storage_path: string;
  preview_url: string;
  alt_text: string;
}

interface ReferenceDraft {
  localId: string;
  ref_type: ReferenceType;
  title: string;
  authors: string;
  publication_year: string;
  source_name: string;
  url: string;
  doi: string;
  notes: string;
}

interface SubmitPostFormProps {
  mode?: "create" | "edit";
  postId?: string;
}

function makeEmptyReference(): ReferenceDraft {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ref_type: "research",
    title: "",
    authors: "",
    publication_year: "",
    source_name: "",
    url: "",
    doi: "",
    notes: "",
  };
}

export function SubmitPostForm({ mode = "create", postId }: SubmitPostFormProps = {}) {
  const router = useRouter();
  const { user, authLoaded, demoMode, settings, categories, topics, nicheTags, refreshMeta } =
    useAppShell();

  const isEditMode = mode === "edit" && Boolean(postId);

  const approvedTopics = useMemo(
    () => topics.filter((t) => t.status === "approved"),
    [topics],
  );

  const [topicId, setTopicId] = useState(approvedTopics[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [stepsMarkdown, setStepsMarkdown] = useState("");
  const [showStepsPreview, setShowStepsPreview] = useState(false);
  const [bestFor, setBestFor] = useState("");
  const [limitations, setLimitations] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [images, setImages] = useState<UploadedImageDraft[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [references, setReferences] = useState<ReferenceDraft[]>([]);
  const [proposeOpen, setProposeOpen] = useState(false);

  // Edit mode fetch states
  const [editLoading, setEditLoading] = useState<boolean>(isEditMode);
  const [editBlockedReason, setEditBlockedReason] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const effectiveTopicId = topicId || approvedTopics[0]?.id || "";

  const selectedTopicCategoryId = useMemo(() => {
    const selected = approvedTopics.find((t) => t.id === effectiveTopicId);
    return selected?.category_id;
  }, [approvedTopics, effectiveTopicId]);

  const loadExistingPost = useCallback(async () => {
    if (!isEditMode || !postId || !user) return;
    setEditLoading(true);
    setEditBlockedReason(null);

    const res = await apiFetch<PostDetailPayload>(`/api/posts/${encodeURIComponent(postId)}`);
    if (!res.ok || !res.data?.post) {
      setEditBlockedReason(res.error || "ไม่พบโพสต์ทริกที่ต้องการแก้ไข");
      setEditLoading(false);
      return;
    }

    const existing = res.data.post;
    if (existing.author?.id !== user.id) {
      setEditBlockedReason("คุณไม่มีสิทธิ์แก้ไขโพสต์ของสมาชิกท่านอื่น");
      setEditLoading(false);
      return;
    }
    if (existing.status === "removed") {
      setEditBlockedReason("โพสต์นี้ถูกลบออกแล้ว จึงไม่สามารถแก้ไขเนื้อหาได้");
      setEditLoading(false);
      return;
    }

    setTopicId(existing.topic_id);
    setTitle(existing.title);
    setSummary(existing.summary);
    setStepsMarkdown(existing.steps_markdown);
    setBestFor(existing.best_for ?? "");
    setLimitations(existing.limitations ?? "");
    setSelectedTagIds(existing.nicheTags.map((t) => t.id));
    setImages(
      existing.images.map((img) => ({
        storage_path: img.storage_path,
        preview_url: img.url ?? img.storage_path,
        alt_text: img.alt_text ?? "",
      })),
    );
    setReferences(
      existing.references.map((ref) => ({
        localId: ref.id || makeEmptyReference().localId,
        ref_type: ref.ref_type,
        title: ref.title ?? "",
        authors: ref.authors ?? "",
        publication_year: ref.publication_year ? String(ref.publication_year) : "",
        source_name: ref.source_name ?? "",
        url: ref.url ?? "",
        doi: ref.doi ?? "",
        notes: ref.notes ?? "",
      })),
    );
    setEditLoading(false);
  }, [isEditMode, postId, user]);

  useEffect(() => {
    if (!authLoaded || !isEditMode || !user) return;
    void loadExistingPost();
  }, [authLoaded, isEditMode, user, loadExistingPost]);

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) => {
      if (prev.includes(tagId)) return prev.filter((id) => id !== tagId);
      if (prev.length >= APP_LIMITS.MAX_POST_NICHE_TAGS) return prev;
      return [...prev, tagId];
    });
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImageError(null);
    if (images.length >= APP_LIMITS.MAX_POST_IMAGES) {
      setImageError(`แนบรูปภาพได้สูงสุด ${APP_LIMITS.MAX_POST_IMAGES} รูปต่อโพสต์`);
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setImageError("รองรับเฉพาะไฟล์ PNG, JPEG และ WebP เท่านั้น");
      return;
    }
    if (file.size > APP_LIMITS.MAX_POST_IMAGE_BYTES) {
      setImageError("ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploadingImage(true);
    const res = await apiFetch<{
      storage_path?: string;
      storagePath?: string;
      path?: string;
      public_url?: string;
      publicUrl?: string;
      url?: string;
    }>("/api/uploads/post-image", {
      method: "POST",
      body: formData,
    });
    setUploadingImage(false);

    if (!res.ok || !res.data) {
      setImageError(res.error || "อัปโหลดรูปภาพไม่สำเร็จ");
      return;
    }

    const storagePath =
      res.data.storage_path ?? res.data.storagePath ?? res.data.path ?? "";
    const previewUrl =
      res.data.public_url ?? res.data.publicUrl ?? res.data.url ?? "";

    if (!storagePath) {
      setImageError("ไม่พบที่อยู่ไฟล์ที่อัปโหลดจากเซิร์ฟเวอร์");
      return;
    }

    setImages((prev) => [
      ...prev,
      {
        storage_path: storagePath,
        preview_url: previewUrl,
        alt_text: "",
      },
    ]);
  };

  const updateReference = (localId: string, patch: Partial<ReferenceDraft>) => {
    setReferences((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)),
    );
  };

  const removeReference = (localId: string) => {
    setReferences((prev) => prev.filter((row) => row.localId !== localId));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!effectiveTopicId) {
      setFormError("กรุณาเลือกหัวข้อเปรียบเทียบ");
      return;
    }
    if (title.trim().length < 4) {
      setFormError("ชื่อทริกต้องมีอย่างน้อย 4 ตัวอักษร");
      return;
    }
    if (summary.trim().length < 10) {
      setFormError("สรุปสั้นต้องมีอย่างน้อย 10 ตัวอักษร");
      return;
    }
    if (stepsMarkdown.trim().length < 20) {
      setFormError("ขั้นตอนวิธีทำต้องมีอย่างน้อย 20 ตัวอักษร");
      return;
    }

    // [P2-UX-6] Validate reference rows that have auxiliary fields filled while leaving title blank
    const incompleteRefIndex = references.findIndex((r) => {
      const hasTitle = r.title.trim().length > 0;
      const hasOtherData = Boolean(
        r.url.trim() ||
          r.doi.trim() ||
          r.authors.trim() ||
          r.notes.trim() ||
          r.source_name.trim() ||
          r.publication_year.trim(),
      );
      return !hasTitle && hasOtherData;
    });
    if (incompleteRefIndex !== -1) {
      setFormError(
        `กรุณาระบุชื่อแหล่งอ้างอิงในรายการแหล่งอ้างอิง #${incompleteRefIndex + 1} (หรือกดลบรายการที่ไม่ต้องการออกก่อนบันทึก)`,
      );
      return;
    }

    const cleanedReferences = references
      .filter((r) => r.title.trim().length > 0)
      .map((r) => {
        const yearNum = r.publication_year.trim()
          ? Number.parseInt(r.publication_year.trim(), 10)
          : null;
        return {
          ref_type: r.ref_type,
          title: r.title.trim(),
          authors: r.authors.trim(),
          publication_year: Number.isFinite(yearNum) ? yearNum : null,
          source_name: r.source_name.trim(),
          url: r.url.trim() || null,
          doi: r.doi.trim() || null,
          notes: r.notes.trim(),
        };
      });

    const payloadBody = JSON.stringify({
      topic_id: effectiveTopicId,
      title: title.trim(),
      summary: summary.trim(),
      steps_markdown: stepsMarkdown.trim(),
      best_for: bestFor.trim(),
      limitations: limitations.trim(),
      niche_tag_ids: selectedTagIds,
      images: images.map((img, index) => ({
        storage_path: img.storage_path,
        alt_text: img.alt_text.trim(),
        sort_order: index,
      })),
      references: cleanedReferences,
    });

    setSubmitting(true);
    if (isEditMode && postId) {
      const res = await apiFetch<{ post: PostRecord }>(
        `/api/posts/${encodeURIComponent(postId)}`,
        {
          method: "PATCH",
          body: payloadBody,
        },
      );
      setSubmitting(false);

      if (!res.ok) {
        setFormError(res.error || "ไม่สามารถบันทึกการแก้ไขโพสต์ได้ กรุณาตรวจสอบข้อมูลอีกครั้ง");
        return;
      }

      router.push(`/posts/${postId}`);
      router.refresh();
      return;
    }

    const res = await apiFetch<{ post: PostRecord }>("/api/posts", {
      method: "POST",
      body: payloadBody,
    });
    setSubmitting(false);

    if (!res.ok || !res.data?.post?.id) {
      setFormError(res.error || "ไม่สามารถเผยแพร่โพสต์ทริกได้ กรุณาตรวจสอบข้อมูลอีกครั้ง");
      return;
    }

    router.push(`/posts/${res.data.post.id}`);
    router.refresh();
  };

  if (!authLoaded || (isEditMode && user && editLoading)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  const loginNextTarget = isEditMode && postId ? `/posts/${postId}/edit` : "/submit";

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="tw-card p-8 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand dark:text-brand-light">
            <Lock className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <h1 className="text-xl font-bold text-ink">
            {isEditMode ? "เข้าสู่ระบบเพื่อแก้ไขโพสต์ทริกของคุณ" : "เข้าสู่ระบบเพื่อแชร์ทริกของคุณ"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            เพื่อให้สมาชิกสามารถรีวิว ถาม-ตอบ และแก้ไขโพสต์ของตนเองได้อย่างปลอดภัย
            กรุณาเข้าสู่ระบบก่อนดำเนินการต่อ
          </p>
          {demoMode && (
            <p className="mt-4 rounded-xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200">
              ขณะนี้ระบบอยู่ในโหมดสาธิต UI (ยังไม่ได้เชื่อมต่อฐานข้อมูล Supabase)
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={`/auth/login?next=${encodeURIComponent(loginNextTarget)}`}
              className="tw-btn-primary"
            >
              เข้าสู่ระบบ
            </Link>
            <Link
              href={`/auth/register?next=${encodeURIComponent(loginNextTarget)}`}
              className="tw-btn-secondary"
            >
              สมัครสมาชิก
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (isEditMode && editBlockedReason) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <div className="tw-card p-8">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" strokeWidth={1.75} />
          <h1 className="mt-4 text-xl font-bold text-ink">ไม่สามารถแก้ไขโพสต์นี้ได้</h1>
          <p className="mt-2 text-sm text-ink-secondary">{editBlockedReason}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {postId && (
              <Link href={`/posts/${postId}`} className="tw-btn-primary">
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                กลับไปหน้าโพสต์
              </Link>
            )}
            <Link href="/profile" className="tw-btn-secondary">
              ไปที่โปรไฟล์ของฉัน
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isEditMode && !settings.allow_new_posts && !user.isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="tw-card p-8">
          <Info className="mx-auto h-10 w-10 text-amber-500" strokeWidth={1.75} />
          <h1 className="mt-4 text-xl font-bold text-ink">ปิดรับโพสต์ใหม่ชั่วคราว</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            ผู้ดูแลระบบปิดรับการเผยแพร่โพสต์ทริกใหม่ชั่วคราว คุณยังสามารถอ่านและรีวิวทริกเดิมได้ตามปกติ
          </p>
          <Link href="/" className="tw-btn-primary mt-6">
            กลับหน้าสำรวจ
          </Link>
        </div>
      </div>
    );
  }

  const cancelHref = isEditMode && postId ? `/posts/${postId}` : "/";

  return (
    <div className="mx-auto max-w-3xl px-4 pb-14 pt-8 sm:px-6">
      <div className="mb-6 space-y-1.5">
        {isEditMode && postId && (
          <Link
            href={`/posts/${postId}`}
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            กลับไปหน้าโพสต์
          </Link>
        )}
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">
          {isEditMode ? "แก้ไขโพสต์ทริกของคุณ" : "แชร์ทริกที่ใช้ได้จริง"}
        </h1>
        <p className="text-sm text-ink-secondary">
          {isEditMode
            ? "ปรับปรุงรายละเอียด ขั้นตอน รูปภาพ หรือแหล่งอ้างอิงให้เป็นปัจจุบันและชัดเจนยิ่งขึ้น"
            : "เลือกหัวข้อที่ตรงเพื่อให้ผู้อ่านนำวิธีของคุณไปเปรียบเทียบกับเทคนิคอื่นในโจทย์เดียวกันได้อย่างยุติธรรม"}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="tw-card space-y-6 p-6 sm:p-8">
        {/* Topic selector + propose modal */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="submit-topic" className="text-sm font-medium text-ink">
              หัวข้อเปรียบเทียบ
            </label>
            <button
              type="button"
              onClick={() => setProposeOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-brand-light"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              เสนอหัวข้อใหม่
            </button>
          </div>
          <select
            id="submit-topic"
            value={effectiveTopicId}
            onChange={(e) => setTopicId(e.target.value)}
            className="tw-input"
            required
          >
            {categories.map((cat) => {
              const catTopics = approvedTopics.filter((t) => t.category_id === cat.id);
              if (catTopics.length === 0) return null;
              return (
                <optgroup key={cat.id} label={cat.name_th}>
                  {catTopics.map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {topic.title_th}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </div>

        {/* Title */}
        <div>
          <label htmlFor="submit-title" className="tw-label">
            ชื่อทริก / เทคนิค
          </label>
          <input
            id="submit-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="เช่น Active Recall คู่กับรอบทบทวน 1-3-7-14 วัน"
            maxLength={140}
            className="tw-input"
            required
          />
          <p className="tw-helper">{title.length}/140 ตัวอักษร</p>
        </div>

        {/* Summary */}
        <div>
          <label htmlFor="submit-summary" className="tw-label">
            สรุปสั้น (จุดเด่นหลักใน 1–2 ประโยค)
          </label>
          <textarea
            id="submit-summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={2}
            maxLength={400}
            placeholder="อธิบายสั้นๆ ว่าวิธีนี้ช่วยแก้ปัญหาอะไรและต่างจากวิธีทั่วไปอย่างไร"
            className="tw-input resize-y"
            required
          />
          <p className="tw-helper">{summary.length}/400 ตัวอักษร</p>
        </div>

        {/* Steps with Safe Preview */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="submit-steps" className="text-sm font-medium text-ink">
              ขั้นตอนวิธีทำ
            </label>
            <button
              type="button"
              onClick={() => setShowStepsPreview((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              {showStepsPreview ? "แก้ไขข้อความ" : "ดูตัวอย่าง"}
            </button>
          </div>
          {showStepsPreview ? (
            <div className="min-h-[160px] rounded-xl border border-border bg-surface-muted/40 p-4">
              <MarkdownLite content={stepsMarkdown} />
            </div>
          ) : (
            <textarea
              id="submit-steps"
              value={stepsMarkdown}
              onChange={(e) => setStepsMarkdown(e.target.value)}
              rows={7}
              maxLength={12000}
              placeholder={
                "1. ขั้นตอนแรก...\n2. ขั้นตอนที่สอง...\n- รองรับหัวข้อ (##), ตัวหนา (**ข้อความ**), และ `โค้ด`"
              }
              className="tw-input resize-y font-sans"
              required
            />
          )}
          <p className="tw-helper">รองรับรายการ 1. / -, หัวข้อ ##, ตัวหนา **ข้อความ** และ `คำสั่ง` (ไม่รองรับ HTML)</p>
        </div>

        {/* Best For & Limitations */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="submit-best-for" className="tw-label">
              เหมาะกับใคร
            </label>
            <textarea
              id="submit-best-for"
              value={bestFor}
              onChange={(e) => setBestFor(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="เช่น สายภาพที่ต้องจำลำดับขั้นตอน..."
              className="tw-input resize-y"
            />
          </div>
          <div>
            <label htmlFor="submit-limitations" className="tw-label">
              ข้อจำกัด / กรณีที่ไม่เหมาะ
            </label>
            <textarea
              id="submit-limitations"
              value={limitations}
              onChange={(e) => setLimitations(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="เช่น ไม่เหมาะกับคืนก่อนสอบวันเดียว..."
              className="tw-input resize-y"
            />
          </div>
        </div>

        {/* Niche tags */}
        <div>
          <span className="tw-label">
            แท็กกลุ่มที่เหมาะ (เลือกได้สูงสุด {APP_LIMITS.MAX_POST_NICHE_TAGS} แท็ก)
          </span>
          <div className="flex flex-wrap gap-2">
            {nicheTags
              .filter((t) => t.is_active)
              .map((tag) => {
                const selected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleTag(tag.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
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

        {/* Multi-Image Uploader */}
        <div className="space-y-3 border-t border-border pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <ImagePlus className="h-4 w-4 text-brand dark:text-brand-light" strokeWidth={1.75} />
                รูปภาพประกอบ (สูงสุด {APP_LIMITS.MAX_POST_IMAGES} รูป)
              </h2>
              <p className="text-xs text-ink-muted">
                PNG, JPEG หรือ WebP ขนาดไม่เกิน 5 MB ต่อรูป — แนะนำให้ลบข้อมูลเมตา EXIF/GPS (เช่น พิกัดสถานที่) ก่อนอัปโหลด และห้ามอัปโหลดข้อมูลส่วนบุคคล (PII) หรือเอกสารยืนยันตัวตน
              </p>
            </div>
            <label className="tw-btn-secondary cursor-pointer py-2 text-xs">
              <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
              {uploadingImage ? "กำลังอัปโหลด..." : "เลือกรูปภาพ"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={uploadingImage || images.length >= APP_LIMITS.MAX_POST_IMAGES}
                onChange={handleImageUpload}
              />
            </label>
          </div>

          {imageError && (
            <p className="text-xs text-rose-700 dark:text-rose-300">{imageError}</p>
          )}

          {images.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {images.map((img, index) => (
                <div
                  key={img.storage_path}
                  className="flex gap-3 rounded-xl border border-border bg-surface-muted/40 p-2.5"
                >
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-surface">
                    <SafeImage
                      src={img.preview_url}
                      alt={img.alt_text || `รูปประกอบ ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                    <input
                      type="text"
                      value={img.alt_text}
                      onChange={(e) =>
                        setImages((prev) =>
                          prev.map((row, i) =>
                            i === index ? { ...row, alt_text: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="คำอธิบายรูป (alt text)"
                      maxLength={200}
                      className="tw-input py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                      className="inline-flex items-center gap-1 self-start text-[11px] font-medium text-rose-700 hover:underline dark:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                      ลบรูปนี้
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic References / Research Builder */}
        <div className="space-y-3 border-t border-border pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                แหล่งอ้างอิงและงานวิจัย (ไม่บังคับ)
              </h2>
              <p className="text-xs text-ink-muted">
                ช่วยเพิ่มความน่าเชื่อถือและให้ผู้อ่านตรวจสอบต่อได้ (ไม่เพิ่มคะแนนรีวิวอัตโนมัติ)
              </p>
            </div>
            <button
              type="button"
              disabled={references.length >= APP_LIMITS.MAX_POST_REFERENCES}
              onClick={() => setReferences((prev) => [...prev, makeEmptyReference()])}
              className="tw-btn-secondary py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              เพิ่มแหล่งอ้างอิง
            </button>
          </div>

          {references.length > 0 && (
            <div className="space-y-3">
              {references.map((ref, idx) => (
                <div
                  key={ref.localId}
                  className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">แหล่งอ้างอิง #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeReference(ref.localId)}
                      className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ลบ
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <select
                      value={ref.ref_type}
                      onChange={(e) =>
                        updateReference(ref.localId, {
                          ref_type: e.target.value as ReferenceType,
                        })
                      }
                      aria-label="ประเภทแหล่งอ้างอิง"
                      className="tw-input text-xs"
                    >
                      {(Object.keys(REFERENCE_TYPE_LABELS) as ReferenceType[]).map((key) => (
                        <option key={key} value={key}>
                          {REFERENCE_TYPE_LABELS[key]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={ref.title}
                      onChange={(e) => updateReference(ref.localId, { title: e.target.value })}
                      placeholder="ชื่องานวิจัย / หนังสือ / บทความ *"
                      maxLength={300}
                      className="tw-input text-xs sm:col-span-2"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={ref.authors}
                      onChange={(e) => updateReference(ref.localId, { authors: e.target.value })}
                      placeholder="ผู้แต่ง"
                      maxLength={300}
                      className="tw-input text-xs"
                    />
                    <input
                      type="number"
                      min={1800}
                      max={2100}
                      value={ref.publication_year}
                      onChange={(e) =>
                        updateReference(ref.localId, { publication_year: e.target.value })
                      }
                      placeholder="ปีที่พิมพ์ (ค.ศ.)"
                      className="tw-input text-xs"
                    />
                    <input
                      type="text"
                      value={ref.source_name}
                      onChange={(e) =>
                        updateReference(ref.localId, { source_name: e.target.value })
                      }
                      placeholder="ชื่อวารสาร / สำนักพิมพ์"
                      maxLength={200}
                      className="tw-input text-xs"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="url"
                      value={ref.url}
                      onChange={(e) => updateReference(ref.localId, { url: e.target.value })}
                      placeholder="ลิงก์ https://..."
                      maxLength={600}
                      className="tw-input text-xs"
                    />
                    <input
                      type="text"
                      value={ref.doi}
                      onChange={(e) => updateReference(ref.localId, { doi: e.target.value })}
                      placeholder="DOI (เช่น 10.1111/...)"
                      maxLength={200}
                      className="tw-input font-mono text-xs"
                    />
                  </div>

                  <input
                    type="text"
                    value={ref.notes}
                    onChange={(e) => updateReference(ref.localId, { notes: e.target.value })}
                    placeholder="สรุปสั้นๆ ว่าแหล่งอ้างอิงนี้เชื่อมโยงกับทริกอย่างไร"
                    maxLength={500}
                    className="tw-input text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Thai PDPA notice */}
        <div className="rounded-xl border border-border bg-surface-muted/60 p-4 text-xs leading-relaxed text-ink-secondary">
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-brand dark:text-brand-light" strokeWidth={1.75} />
            ข้อตกลงด้านข้อมูลส่วนบุคคล (PDPA) และเนื้อหาสาธารณะ
          </p>
          <p className="mt-1">
            เนื้อหาและรูปภาพที่โพสต์ในหน้านี้จะแสดงต่อสาธารณะเพื่อประโยชน์ของชุมชน โปรดหลีกเลี่ยงการแนบข้อมูลส่วนบุคคลของตนเองหรือผู้อื่น (เช่น อีเมล เบอร์โทรศัพท์ เอกสารประจำตัว) และแนะนำให้ลบข้อมูลเมตา EXIF/GPS ออกจากรูปภาพก่อนอัปโหลด ระบบจะแสดงเฉพาะชื่อแสดงผลของคุณเท่านั้น อ่านเพิ่มเติมใน{" "}
            <Link
              href="/privacy"
              className="font-semibold text-brand underline underline-offset-2 hover:text-brand-hover dark:text-brand-light"
            >
              ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA)
            </Link>
          </p>
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link href={cancelHref} className="tw-btn-secondary">
            ยกเลิก
          </Link>
          <button type="submit" disabled={submitting || uploadingImage} className="tw-btn-primary px-6">
            {submitting
              ? isEditMode
                ? "กำลังบันทึก..."
                : "กำลังเผยแพร่..."
              : isEditMode
                ? "บันทึกการแก้ไข"
                : "เผยแพร่ทริก"}
          </button>
        </div>
      </form>

      <ProposeTopicModal
        open={proposeOpen}
        onClose={() => setProposeOpen(false)}
        categories={categories}
        defaultCategoryId={selectedTopicCategoryId}
        onSuccess={(created) => {
          if (created.status === "approved") {
            setTopicId(created.id);
          }
          void refreshMeta();
        }}
      />
    </div>
  );
}
