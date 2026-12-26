"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Plus, Tag, Trash2 } from "lucide-react";
import { apiFetch, slugifyAscii } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import type { Category, NicheTag } from "@/types/domain";

export function AdminTaxonomyPanel() {
  const { refreshMeta } = useAppShell();
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<NicheTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create category draft
  const [catSlug, setCatSlug] = useState("");
  const [catNameTh, setCatNameTh] = useState("");
  const [catNameEn, setCatNameEn] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catIcon, setCatIcon] = useState("Layers");
  const [creatingCat, setCreatingCat] = useState(false);

  // Create tag draft
  const [tagSlug, setTagSlug] = useState("");
  const [tagLabelTh, setTagLabelTh] = useState("");
  const [tagDesc, setTagDesc] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [catRes, tagRes] = await Promise.all([
      apiFetch<{ categories: Category[] }>("/api/admin/categories"),
      apiFetch<{ nicheTags: NicheTag[] }>("/api/admin/niche-tags"),
    ]);
    if (catRes.ok && catRes.data) setCategories(catRes.data.categories);
    else setError(catRes.error || "ไม่สามารถโหลดหมวดหมู่ได้");
    if (tagRes.ok && tagRes.data) setTags(tagRes.data.nicheTags);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanSlug = slugifyAscii(catSlug);
    if (cleanSlug.length < 2) {
      setError("รหัสย่อหมวดหมู่ (slug) ต้องเป็นภาษาอังกฤษตัวเล็ก/ตัวเลข/ขีดกลางอย่างน้อย 2 ตัว");
      return;
    }
    setCreatingCat(true);
    const res = await apiFetch<{ category: Category }>("/api/admin/categories", {
      method: "POST",
      body: JSON.stringify({
        slug: cleanSlug,
        name_th: catNameTh.trim(),
        name_en: catNameEn.trim() || null,
        description: catDesc.trim(),
        icon_name: catIcon.trim() || "Layers",
        sort_order: categories.length + 1,
        is_active: true,
      }),
    });
    setCreatingCat(false);
    if (!res.ok) {
      setError(res.error || "ไม่สามารถสร้างหมวดหมู่ได้");
      return;
    }
    setCatSlug("");
    setCatNameTh("");
    setCatNameEn("");
    setCatDesc("");
    setNotice("เพิ่มหมวดหมู่เรียบร้อยแล้ว");
    await loadAll();
    void refreshMeta();
  };

  const toggleCategoryActive = async (cat: Category) => {
    setError(null);
    setNotice(null);
    const res = await apiFetch(`/api/admin/categories/${encodeURIComponent(cat.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !cat.is_active }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถอัปเดตหมวดหมู่ได้");
      return;
    }
    setNotice(`${cat.name_th}: ${!cat.is_active ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว"}`);
    await loadAll();
    void refreshMeta();
  };

  const deleteCategory = async (cat: Category) => {
    setError(null);
    setNotice(null);
    const res = await apiFetch(`/api/admin/categories/${encodeURIComponent(cat.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถลบหมวดหมู่ได้");
      return;
    }
    setNotice(`ลบหมวดหมู่ ${cat.name_th} แล้ว`);
    await loadAll();
    void refreshMeta();
  };

  const handleCreateTag = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanSlug = slugifyAscii(tagSlug);
    if (cleanSlug.length < 2) {
      setError("รหัสย่อแท็ก (slug) ต้องเป็นภาษาอังกฤษตัวเล็ก/ตัวเลข/ขีดกลางอย่างน้อย 2 ตัว");
      return;
    }
    setCreatingTag(true);
    const res = await apiFetch<{ nicheTag: NicheTag }>("/api/admin/niche-tags", {
      method: "POST",
      body: JSON.stringify({
        slug: cleanSlug,
        label_th: tagLabelTh.trim(),
        description: tagDesc.trim(),
        sort_order: tags.length + 1,
        is_active: true,
      }),
    });
    setCreatingTag(false);
    if (!res.ok) {
      setError(res.error || "ไม่สามารถสร้างแท็กได้");
      return;
    }
    setTagSlug("");
    setTagLabelTh("");
    setTagDesc("");
    setNotice("เพิ่มแท็กกลุ่มเฉพาะเรียบร้อยแล้ว");
    await loadAll();
    void refreshMeta();
  };

  const toggleTagActive = async (tag: NicheTag) => {
    setError(null);
    setNotice(null);
    const res = await apiFetch(`/api/admin/niche-tags/${encodeURIComponent(tag.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !tag.is_active }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถอัปเดตแท็กได้");
      return;
    }
    setNotice(`${tag.label_th}: ${!tag.is_active ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว"}`);
    await loadAll();
    void refreshMeta();
  };

  const deleteTag = async (tag: NicheTag) => {
    setError(null);
    setNotice(null);
    const res = await apiFetch(`/api/admin/niche-tags/${encodeURIComponent(tag.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถลบแท็กได้");
      return;
    }
    setNotice(`ลบแท็ก ${tag.label_th} แล้ว`);
    await loadAll();
    void refreshMeta();
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      )}

      {/* Categories */}
      <div className="tw-card p-5 sm:p-6">
        <h2 className="text-base font-bold text-ink">จัดการหมวดหมู่หลัก</h2>
        <form onSubmit={handleCreateCategory} className="mt-4 grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={catSlug}
            onChange={(e) => setCatSlug(e.target.value)}
            placeholder="slug (เช่น career-growth)"
            className="tw-input font-mono text-xs sm:col-span-3"
            required
          />
          <input
            type="text"
            value={catNameTh}
            onChange={(e) => setCatNameTh(e.target.value)}
            placeholder="ชื่อหมวดหมู่ภาษาไทย *"
            className="tw-input text-xs sm:col-span-3"
            required
          />
          <input
            type="text"
            value={catNameEn}
            onChange={(e) => setCatNameEn(e.target.value)}
            placeholder="ชื่อภาษาอังกฤษ"
            className="tw-input text-xs sm:col-span-2"
          />
          <select
            value={catIcon}
            onChange={(e) => setCatIcon(e.target.value)}
            aria-label="ไอคอนหมวดหมู่"
            className="tw-input text-xs sm:col-span-2"
          >
            {[
              "Layers",
              "GraduationCap",
              "Sun",
              "Laptop",
              "HeartPulse",
              "Wallet",
              "MessageSquare",
              "BookOpen",
              "Briefcase",
              "Code2",
              "Lightbulb",
              "Wrench",
            ].map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={creatingCat}
            className="tw-btn-primary py-2 text-xs sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            เพิ่ม
          </button>
          <input
            type="text"
            value={catDesc}
            onChange={(e) => setCatDesc(e.target.value)}
            placeholder="คำอธิบายสั้นๆ (ไม่บังคับ)"
            className="tw-input text-xs sm:col-span-12"
          />
        </form>

        <div className="mt-5 overflow-x-auto">
          {loading ? (
            <div className="h-32 animate-pulse rounded-xl bg-surface-muted" />
          ) : (
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="py-2 pr-3 font-medium">หมวดหมู่</th>
                  <th className="py-2 pr-3 font-medium">slug</th>
                  <th className="py-2 pr-3 font-medium">สถานะ</th>
                  <th className="py-2 text-right font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="py-2.5 pr-3 font-medium text-ink">{cat.name_th}</td>
                    <td className="py-2.5 pr-3 font-mono text-ink-muted">{cat.slug}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          cat.is_active
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "bg-surface-muted text-ink-muted"
                        }`}
                      >
                        {cat.is_active ? "เปิดใช้งาน" : "ปิดอยู่"}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCategoryActive(cat)}
                          className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {cat.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCategory(cat)}
                          aria-label={`ลบหมวดหมู่ ${cat.name_th}`}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Niche Tags */}
      <div className="tw-card p-5 sm:p-6">
        <h2 className="flex items-center gap-1.5 text-base font-bold text-ink">
          <Tag className="h-4 w-4 text-brand dark:text-brand-light" strokeWidth={1.75} />
          จัดการแท็กกลุ่มเฉพาะ (Niche Tags)
        </h2>
        <form onSubmit={handleCreateTag} className="mt-4 grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={tagSlug}
            onChange={(e) => setTagSlug(e.target.value)}
            placeholder="slug (เช่น auditory-learner)"
            className="tw-input font-mono text-xs sm:col-span-3"
            required
          />
          <input
            type="text"
            value={tagLabelTh}
            onChange={(e) => setTagLabelTh(e.target.value)}
            placeholder="ชื่อแท็กภาษาไทย *"
            className="tw-input text-xs sm:col-span-3"
            required
          />
          <input
            type="text"
            value={tagDesc}
            onChange={(e) => setTagDesc(e.target.value)}
            placeholder="คำอธิบาย"
            className="tw-input text-xs sm:col-span-4"
          />
          <button
            type="submit"
            disabled={creatingTag}
            className="tw-btn-primary py-2 text-xs sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            เพิ่ม
          </button>
        </form>

        <div className="mt-5 overflow-x-auto">
          {loading ? (
            <div className="h-32 animate-pulse rounded-xl bg-surface-muted" />
          ) : (
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="py-2 pr-3 font-medium">แท็ก</th>
                  <th className="py-2 pr-3 font-medium">slug</th>
                  <th className="py-2 pr-3 font-medium">สถานะ</th>
                  <th className="py-2 text-right font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tags.map((tag) => (
                  <tr key={tag.id}>
                    <td className="py-2.5 pr-3 font-medium text-ink">{tag.label_th}</td>
                    <td className="py-2.5 pr-3 font-mono text-ink-muted">{tag.slug}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          tag.is_active
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "bg-surface-muted text-ink-muted"
                        }`}
                      >
                        {tag.is_active ? "เปิดใช้งาน" : "ปิดอยู่"}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleTagActive(tag)}
                          className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {tag.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTag(tag)}
                          aria-label={`ลบแท็ก ${tag.label_th}`}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
