"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  FileText,
  Info,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { apiFetch, formatThaiDate } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { RoleBadge, VerifiedExpertBadge } from "@/app/components/Badges";
import { CategoryIcon } from "@/app/components/CategoryIcon";
import { SafeImage } from "@/app/components/SafeImage";
import { APP_LIMITS, EXPERT_APPLICATION_STATUS_LABELS } from "@/lib/constants";
import type { Category, ExpertApplication, PublicProfile } from "@/types/domain";

interface PublicExpertItem {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: PublicProfile["role"];
  categories: Array<Pick<Category, "id" | "slug" | "name_th"> & { headline: string | null }>;
}

interface EvidenceDraft {
  storage_path: string;
  fileName: string;
  mime: string;
}

const APP_STATUS_BADGE: Record<ExpertApplication["status"], string> = {
  pending:
    "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200",
  approved:
    "border-emerald-300/80 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200",
  rejected:
    "border-rose-300/80 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200",
  revoked:
    "border-border-strong bg-surface-muted text-ink-secondary",
};

export function ExpertsClient() {
  const { user, authLoaded, demoMode, settings, categories } = useAppShell();

  const [experts, setExperts] = useState<PublicExpertItem[]>([]);
  const [loadingExperts, setLoadingExperts] = useState(true);
  const [myApps, setMyApps] = useState<ExpertApplication[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);

  // Application form state
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [headline, setHeadline] = useState("");
  const [credentials, setCredentials] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<EvidenceDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [confirmDeleteAppId, setConfirmDeleteAppId] = useState<string | null>(null);
  const [appActionError, setAppActionError] = useState<string | null>(null);

  const effectiveCategoryId = categoryId || categories[0]?.id || "";

  const loadDirectory = useCallback(async () => {
    setLoadingExperts(true);
    const res = await apiFetch<{ experts: PublicExpertItem[]; demoMode: boolean }>("/api/experts");
    if (res.ok && res.data && Array.isArray(res.data.experts)) {
      setExperts(res.data.experts);
    } else {
      setExperts([]);
    }
    setLoadingExperts(false);
  }, []);

  const loadMyApplications = useCallback(async () => {
    if (!user || demoMode) {
      setMyApps([]);
      return;
    }
    setLoadingApps(true);
    const res = await apiFetch<{ applications: ExpertApplication[] }>(
      "/api/experts/applications",
    );
    if (res.ok && res.data && Array.isArray(res.data.applications)) {
      setMyApps(res.data.applications);
    }
    setLoadingApps(false);
  }, [user, demoMode]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (authLoaded) {
      void loadMyApplications();
    }
  }, [authLoaded, loadMyApplications]);

  const expertsByCategory = useMemo(() => {
    const groups = new Map<string, { category: Category; list: Array<PublicExpertItem & { headline: string | null }> }>();
    for (const cat of categories.filter((c) => c.is_active)) {
      groups.set(cat.id, { category: cat, list: [] });
    }
    for (const expert of experts) {
      for (const catEntry of expert.categories) {
        const group = groups.get(catEntry.id);
        if (group) {
          group.list.push({ ...expert, headline: catEntry.headline });
        }
      }
    }
    return Array.from(groups.values()).filter((g) => g.list.length > 0);
  }, [categories, experts]);

  const handleEvidenceUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError(null);
    if (evidenceFiles.length >= APP_LIMITS.MAX_EVIDENCE_FILES) {
      setUploadError(`แนบไฟล์หลักฐานได้สูงสุด ${APP_LIMITS.MAX_EVIDENCE_FILES} ไฟล์`);
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(file.type)) {
      setUploadError("รองรับเฉพาะ PNG, JPEG, WebP หรือ PDF เท่านั้น");
      return;
    }
    if (file.size > APP_LIMITS.MAX_EVIDENCE_FILE_BYTES) {
      setUploadError("ขนาดไฟล์หลักฐานต้องไม่เกิน 10 MB");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    const res = await apiFetch<{ path: string; storage_path: string; mime: string }>(
      "/api/uploads/evidence",
      {
        method: "POST",
        body: formData,
      },
    );
    setUploading(false);

    if (!res.ok || !res.data) {
      setUploadError(res.error || "อัปโหลดเอกสารหลักฐานไม่สำเร็จ");
      return;
    }

    const storagePath = res.data.storage_path || res.data.path;
    if (!storagePath) {
      setUploadError("ไม่พบที่อยู่ไฟล์ที่บันทึกจากเซิร์ฟเวอร์");
      return;
    }

    setEvidenceFiles((prev) => [
      ...prev,
      {
        storage_path: storagePath,
        fileName: file.name,
        mime: res.data?.mime || file.type,
      },
    ]);
  };

  const handleSubmitApplication = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!effectiveCategoryId) {
      setFormError("กรุณาเลือกหมวดหมู่ที่ต้องการยื่นรับรอง");
      return;
    }
    if (headline.trim().length < 4) {
      setFormError("กรุณาระบุตำแหน่งหรือความเชี่ยวชาญอย่างน้อย 4 ตัวอักษร");
      return;
    }
    if (credentials.trim().length < 20) {
      setFormError("กรุณาอธิบายประสบการณ์หรือคุณวุฒิอย่างน้อย 20 ตัวอักษร");
      return;
    }

    setSubmitting(true);
    const res = await apiFetch<{ application: ExpertApplication }>(
      "/api/experts/applications",
      {
        method: "POST",
        body: JSON.stringify({
          category_id: effectiveCategoryId,
          headline: headline.trim(),
          credentials_summary: credentials.trim(),
          portfolio_url: portfolioUrl.trim() || null,
          evidence_paths: evidenceFiles.map((f) => f.storage_path),
        }),
      },
    );
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error || "ไม่สามารถส่งคำขอรับรองได้");
      return;
    }

    setHeadline("");
    setCredentials("");
    setPortfolioUrl("");
    setEvidenceFiles([]);
    setFormSuccess("ส่งคำขอรับรองผู้เชี่ยวชาญเรียบร้อยแล้ว อยู่ระหว่างรอ Admin ตรวจสอบ");
    await loadMyApplications();
  };

  const handleWithdraw = async (applicationId: string) => {
    setAppActionError(null);
    setWithdrawingId(applicationId);
    const res = await apiFetch(`/api/experts/applications/${encodeURIComponent(applicationId)}`, {
      method: "DELETE",
    });
    setWithdrawingId(null);
    if (res.ok) {
      setConfirmDeleteAppId(null);
      await loadMyApplications();
    } else {
      setAppActionError(res.error || "ไม่สามารถลบคำขอได้");
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-6">
      {/* Header */}
      <div className="border-b border-border pb-6">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <BadgeCheck className="h-4 w-4" strokeWidth={1.75} />
          ผู้เชี่ยวชาญที่ผ่านการตรวจสอบคุณวุฒิ
        </p>
        <h1 className="mt-1.5 text-2xl font-bold text-ink sm:text-3xl">
          ทำเนียบผู้เชี่ยวชาญและระบบยื่นรับรอง
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
          ผู้เชี่ยวชาญที่ผ่านการอนุมัติจาก Admin จะได้รับตราเฉพาะหมวดหมู่ คะแนนรีวิวและหมายเหตุจะแสดงแยกจากเสียงส่วนมากอย่างชัดเจน (ไม่มีการเปิดเผยอีเมลหรือเอกสารหลักฐานต่อสาธารณะ)
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Directory Column */}
        <section className="space-y-6 lg:col-span-7">
          <h2 className="text-lg font-bold text-ink">ผู้เชี่ยวชาญที่รับรองแล้ว</h2>

          {loadingExperts ? (
            <div className="space-y-3">
              <div className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
              <div className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
            </div>
          ) : expertsByCategory.length === 0 ? (
            <div className="tw-card p-10 text-center">
              <BadgeCheck className="mx-auto h-10 w-10 text-ink-muted/60" strokeWidth={1.75} />
              <h3 className="mt-3 text-base font-bold text-ink">
                ยังไม่มีรายชื่อผู้เชี่ยวชาญที่เผยแพร่
              </h3>
              <p className="mt-1 text-sm text-ink-secondary">
                {demoMode
                  ? "ในโหมดสาธิต UI ยังไม่เชื่อมต่อฐานข้อมูล Supabase เมื่อเปิดใช้งานจริงจะแสดงผู้เชี่ยวชาญที่ผ่านการอนุมัติตามหมวดหมู่"
                  : "หากคุณมีประสบการณ์หรือคุณวุฒิในหมวดใด สามารถยื่นสมัครทางด้านขวาเพื่อให้ Admin ตรวจสอบได้"}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {expertsByCategory.map(({ category, list }) => (
                <div key={category.id} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand dark:text-brand-light">
                      <CategoryIcon name={category.icon_name} className="h-4 w-4" />
                    </span>
                    <h3 className="text-sm font-bold text-ink">{category.name_th}</h3>
                  </div>

                  <div className="grid gap-3">
                    {list.map((expert) => (
                      <div
                        key={`${category.id}-${expert.user_id}`}
                        className="tw-card flex items-start gap-4 p-4"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-50 text-sm font-bold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                          {expert.avatar_url ? (
                            <SafeImage
                              src={expert.avatar_url}
                              alt={expert.display_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            expert.display_name.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{expert.display_name}</span>
                            <VerifiedExpertBadge categoryName={category.name_th} compact />
                            <RoleBadge role={expert.role} />
                          </div>
                          {expert.headline && (
                            <p className="text-xs font-medium text-brand-800 dark:text-brand-200">
                              {expert.headline}
                            </p>
                          )}
                          {expert.bio && (
                            <p className="text-xs leading-relaxed text-ink-secondary">{expert.bio}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Application Column */}
        <aside className="space-y-6 lg:col-span-5">
          <div className="tw-card p-6">
            <h2 className="text-base font-bold text-ink">ยื่นขอรับรองเป็นผู้เชี่ยวชาญ</h2>
            <p className="mt-1 text-xs text-ink-secondary">
              เฉพาะ Admin เท่านั้นที่สามารถเปิดดูไฟล์หลักฐานและอนุมัติสิทธิ์ผู้เชี่ยวชาญได้
            </p>

            <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                การคุ้มครองเอกสารหลักฐาน (PDPA)
              </p>
              <p className="mt-1">
                ไฟล์ที่อัปโหลดจะถูกเก็บในพื้นที่จัดเก็บส่วนตัว (expert-evidence) และเข้าถึงได้เฉพาะผู้ดูแลระบบหลัก (Admin) ผ่านลิงก์ชั่วคราว 60 วินาทีพร้อมบันทึก Audit Log เท่านั้น
                โดยคุณสามารถลบคำขอและไฟล์หลักฐานได้ทุกเมื่อในส่วนสถานะคำขอของฉันด้านล่าง (อ่านรายละเอียดที่{" "}
                <Link
                  href="/privacy"
                  className="font-semibold underline underline-offset-2 hover:opacity-80"
                >
                  ประกาศคุ้มครองข้อมูลส่วนบุคคล
                </Link>
                )
              </p>
              <p className="mt-2 rounded-lg border border-amber-300/70 bg-amber-50/90 px-2.5 py-2 text-[11px] leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                <strong className="font-semibold">คำเตือนข้อมูลอ่อนไหว (PDPA § 26):</strong>{" "}
                ห้ามส่งบัตรประชาชน เลขบัตรประจำตัวประชาชน 13 หลัก ศาสนา กรุ๊ปเลือด หรือข้อมูลสุขภาพ — โปรดปกปิด (redact) ข้อมูลอ่อนไหวและลบข้อมูลเมตา EXIF/GPS ก่อนอัปโหลดเสมอ
              </p>
            </div>

            {demoMode ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>โหมดสาธิต UI — ระบบยื่นรับรองจะเปิดใช้งานเมื่อเชื่อมต่อฐานข้อมูล Supabase แล้ว</span>
              </div>
            ) : !user ? (
              <div className="mt-5 space-y-3 rounded-xl border border-border bg-surface-muted/50 p-5 text-center">
                <Lock className="mx-auto h-6 w-6 text-ink-muted" strokeWidth={1.75} />
                <p className="text-xs text-ink-secondary">
                  เข้าสู่ระบบก่อนส่งคำขอรับรองและอัปโหลดไฟล์หลักฐานส่วนตัว
                </p>
                <Link href="/auth/login?next=/experts" className="tw-btn-primary w-full">
                  เข้าสู่ระบบ
                </Link>
              </div>
            ) : !settings.allow_expert_applications && !user.isAdmin ? (
              <p className="mt-4 text-xs text-ink-muted">ขณะนี้ปิดรับคำขอรับรองผู้เชี่ยวชาญชั่วคราว</p>
            ) : (
              <form onSubmit={handleSubmitApplication} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="exp-cat" className="tw-label text-xs">
                    หมวดหมู่ที่ต้องการรับรอง
                  </label>
                  <select
                    id="exp-cat"
                    value={effectiveCategoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="tw-input text-sm"
                    required
                  >
                    {categories
                      .filter((c) => c.is_active)
                      .map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name_th}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="exp-headline" className="tw-label text-xs">
                    ตำแหน่ง / ความเชี่ยวชาญหลัก
                  </label>
                  <input
                    id="exp-headline"
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="เช่น ครูแนะแนว / นักโภชนาการ / วิศวกรซอฟต์แวร์"
                    maxLength={160}
                    className="tw-input text-sm"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="exp-credentials" className="tw-label text-xs">
                    สรุปประสบการณ์และคุณวุฒิ
                  </label>
                  <textarea
                    id="exp-credentials"
                    value={credentials}
                    onChange={(e) => setCredentials(e.target.value)}
                    rows={4}
                    maxLength={3000}
                    placeholder="อธิบายประวัติการทำงาน วุฒิการศึกษา หรือผลงานที่ตรวจสอบได้ (อย่างน้อย 20 ตัวอักษร)"
                    className="tw-input resize-y text-sm"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="exp-portfolio" className="tw-label text-xs">
                    ลิงก์ผลงาน/โปรไฟล์วิชาชีพ (ไม่บังคับ)
                  </label>
                  <input
                    id="exp-portfolio"
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://..."
                    maxLength={600}
                    className="tw-input text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink">
                      เอกสารหลักฐานส่วนตัว (สูงสุด 5 ไฟล์)
                    </span>
                    <label className="tw-btn-secondary cursor-pointer px-3 py-1.5 text-xs">
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {uploading ? "กำลังอัปโหลด..." : "แนบไฟล์"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        className="sr-only"
                        disabled={uploading || evidenceFiles.length >= APP_LIMITS.MAX_EVIDENCE_FILES}
                        onChange={handleEvidenceUpload}
                      />
                    </label>
                  </div>
                  <p className="text-[11px] leading-relaxed text-ink-muted">
                    PNG, JPEG, WebP หรือ PDF ไม่เกิน 10 MB ต่อไฟล์ — ปกปิดเลขบัตร 13 หลัก ศาสนา กรุ๊ปเลือด และข้อมูลอ่อนไหวตาม PDPA § 26 ก่อนอัปโหลด
                  </p>
                  {uploadError && (
                    <p className="text-xs text-rose-700 dark:text-rose-300">{uploadError}</p>
                  )}
                  {evidenceFiles.length > 0 && (
                    <ul className="space-y-1.5">
                      {evidenceFiles.map((file) => (
                        <li
                          key={file.storage_path}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-xs"
                        >
                          <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
                            <span className="truncate">{file.fileName}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEvidenceFiles((prev) =>
                                prev.filter((f) => f.storage_path !== file.storage_path),
                              )
                            }
                            aria-label="ลบไฟล์"
                            className="text-rose-600 hover:text-rose-800 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{formError}</span>
                  </div>
                )}
                {formSuccess && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{formSuccess}</span>
                  </div>
                )}

                <button type="submit" disabled={submitting || uploading} className="tw-btn-primary w-full">
                  {submitting ? "กำลังส่งคำขอ..." : "ส่งคำขอรับรอง"}
                </button>
              </form>
            )}
          </div>

          {/* My Applications */}
          {user && !demoMode && (
            <div className="tw-card p-6">
              <h3 className="text-sm font-bold text-ink">สถานะคำขอของฉัน</h3>
              {appActionError && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{appActionError}</span>
                </div>
              )}
              {loadingApps ? (
                <div className="mt-3 h-20 animate-pulse rounded-xl bg-surface-muted" />
              ) : myApps.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">คุณยังไม่เคยส่งคำขอรับรอง</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {myApps.map((app) => {
                    const isApproved = app.status === "approved";
                    const isPending = app.status === "pending";
                    const confirming = confirmDeleteAppId === app.id;
                    return (
                      <div
                        key={app.id}
                        className="rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">{app.headline}</p>
                            <p className="text-ink-muted">
                              {app.category?.name_th ?? "หมวดหมู่"} • {formatThaiDate(app.created_at)}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${APP_STATUS_BADGE[app.status]}`}
                          >
                            {EXPERT_APPLICATION_STATUS_LABELS[app.status]}
                          </span>
                        </div>
                        {app.admin_note && (
                          <p className="mt-2 rounded-lg bg-surface p-2 text-ink-secondary">
                            หมายเหตุผู้ตรวจ: {app.admin_note}
                          </p>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span>ไฟล์หลักฐานส่วนตัว: {app.evidence_paths?.length ?? 0} ไฟล์</span>
                          {!confirming && (
                            <button
                              type="button"
                              disabled={withdrawingId === app.id}
                              onClick={() => {
                                setAppActionError(null);
                                if (isApproved) {
                                  setConfirmDeleteAppId(app.id);
                                } else {
                                  void handleWithdraw(app.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline dark:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                              {withdrawingId === app.id
                                ? "กำลังลบ..."
                                : isPending
                                  ? "ถอนคำขอ"
                                  : "ลบคำขอและไฟล์"}
                            </button>
                          )}
                        </div>
                        {confirming && (
                          <div className="mt-3 space-y-2 rounded-lg border border-rose-300/80 bg-rose-50/90 p-3 text-[11px] leading-relaxed text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-100">
                            <p>
                              <strong className="font-semibold">คำเตือน:</strong>{" "}
                              คำขอนี้ได้รับการอนุมัติแล้ว การลบจะลบข้อมูลคำขอและไฟล์หลักฐานส่วนตัวใน{" "}
                              <code className="font-mono">expert-evidence</code> ถาวรและไม่สามารถกู้คืนได้
                              (หากต้องการเพิกถอนตราผู้เชี่ยวชาญด้วย กรุณาแจ้งผู้ดูแลระบบ)
                            </p>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAppId(null)}
                                className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                disabled={withdrawingId === app.id}
                                onClick={() => void handleWithdraw(app.id)}
                                className="tw-btn-danger px-2.5 py-1 text-[11px]"
                              >
                                {withdrawingId === app.id ? "กำลังลบ..." : "ยืนยันลบคำขอและไฟล์"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
