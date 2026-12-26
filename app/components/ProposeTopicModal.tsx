"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { apiFetch, slugifyAscii } from "@/app/components/api";
import type { Category, Topic } from "@/types/domain";

interface ProposeTopicModalProps {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  defaultCategoryId?: string;
  onSuccess?: (topic: Topic) => void;
}

export function ProposeTopicModal({
  open,
  onClose,
  categories,
  defaultCategoryId,
  onSuccess,
}: ProposeTopicModalProps) {
  const [categoryId, setCategoryId] = useState(
    defaultCategoryId || categories[0]?.id || "",
  );
  const [titleTh, setTitleTh] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCategoryId(defaultCategoryId || categories[0]?.id || "");
    setTitleTh("");
    setSlug("");
    setDescription("");
    setError(null);
    setSuccessMessage(null);
  }, [open, defaultCategoryId, categories]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!categoryId) {
      setError("กรุณาเลือกหมวดหมู่");
      return;
    }
    if (titleTh.trim().length < 2) {
      setError("ชื่อหัวข้อต้องมีอย่างน้อย 2 ตัวอักษร");
      return;
    }

    const cleanedSlug = slug.trim() ? slugifyAscii(slug) : undefined;
    if (slug.trim() && (!cleanedSlug || cleanedSlug.length < 2)) {
      setError("รหัสย่อ (slug) ต้องเป็นภาษาอังกฤษตัวเล็ก ตัวเลข หรือขีดกลาง (-) อย่างน้อย 2 ตัว");
      return;
    }

    setSubmitting(true);
    const res = await apiFetch<Topic | { topic: Topic }>("/api/topics", {
      method: "POST",
      body: JSON.stringify({
        category_id: categoryId,
        title_th: titleTh.trim(),
        slug: cleanedSlug,
        description: description.trim(),
      }),
    });
    setSubmitting(false);

    if (!res.ok || !res.data) {
      setError(res.error || "ไม่สามารถส่งคำขอเสนอหัวข้อใหม่ได้");
      return;
    }

    const createdTopic = "topic" in res.data ? res.data.topic : res.data;
    setSuccessMessage(
      createdTopic.status === "approved"
        ? "เพิ่มหัวข้อเรียบร้อยแล้ว"
        : "ส่งหัวข้อใหม่แล้ว อยู่ระหว่างรอผู้ดูแลตรวจสอบก่อนเผยแพร่สาธารณะ",
    );
    setTitleTh("");
    setSlug("");
    setDescription("");
    onSuccess?.(createdTopic);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="propose-topic-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-card-hover">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="propose-topic-title" className="text-lg font-bold text-ink">
              เสนอหัวข้อเปรียบเทียบใหม่
            </h2>
            <p className="mt-1 text-xs text-ink-secondary">
              หัวข้อใหม่จะช่วยให้สมาชิกนำหลายวิธีมาเทียบคะแนนในโจทย์เดียวกันได้
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="propose-category" className="tw-label">
              หมวดหมู่หลัก
            </label>
            <select
              id="propose-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="tw-input"
              required
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name_th}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="propose-title" className="tw-label">
              ชื่อหัวข้อ (ภาษาไทย)
            </label>
            <input
              id="propose-title"
              type="text"
              value={titleTh}
              onChange={(e) => setTitleTh(e.target.value)}
              placeholder="เช่น วิธีการอ่านหนังสือเตรียมสอบสายคำนวณ"
              maxLength={120}
              className="tw-input"
              required
            />
          </div>

          <div>
            <label htmlFor="propose-slug" className="tw-label">
              รหัสย่อ URL (ไม่บังคับ)
            </label>
            <input
              id="propose-slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="เช่น math-exam-prep"
              maxLength={80}
              className="tw-input font-mono text-xs"
            />
            <p className="tw-helper">ใช้ตัวพิมพ์เล็ก a-z ตัวเลข และขีดกลาง (-)</p>
          </div>

          <div>
            <label htmlFor="propose-desc" className="tw-label">
              คำอธิบายสั้นๆ
            </label>
            <textarea
              id="propose-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="อธิบายขอบเขตของหัวข้อนี้ เพื่อลดความซ้ำซ้อนกับหัวข้อเดิม"
              rows={3}
              maxLength={500}
              className="tw-input resize-y"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="tw-btn-secondary">
              ปิด
            </button>
            <button type="submit" disabled={submitting} className="tw-btn-primary">
              {submitting ? "กำลังส่ง..." : "ส่งเสนอหัวข้อ"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
