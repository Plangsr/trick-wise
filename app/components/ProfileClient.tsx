"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { apiFetch } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { RoleBadge, VerifiedExpertBadge } from "@/app/components/Badges";
import { USER_ROLE_LABELS } from "@/lib/constants";
import type { PublicProfile } from "@/types/domain";

type ProfileGetPayload =
  | {
      id: string;
      display_name: string;
      bio: string;
      avatar_url: string | null;
      role: PublicProfile["role"];
      is_banned: boolean;
      suspended_until: string | null;
      expertCategoryIds?: string[];
    }
  | { profile: PublicProfile };

export function ProfileClient() {
  const router = useRouter();
  const { user, authLoaded, demoMode, categories, refreshUser, signOut } = useAppShell();

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    if (!user || demoMode) {
      setProfileLoading(false);
      setProfileLoaded(false);
      setProfileLoadError(null);
      return;
    }

    setProfileLoading(true);
    setProfileLoadError(null);
    const res = await apiFetch<ProfileGetPayload>("/api/profile");
    const raw = res.data;
    const profile =
      raw && "profile" in raw
        ? raw.profile
        : raw && "display_name" in raw
          ? raw
          : null;
    if (
      !res.ok ||
      !profile ||
      typeof profile.display_name !== "string" ||
      typeof profile.bio !== "string"
    ) {
      setProfileLoaded(false);
      setProfileLoadError(
        res.error ||
          "ไม่สามารถโหลดข้อมูลโปรไฟล์ปัจจุบันได้ ระบบปิดการแก้ไขชั่วคราวเพื่อป้องกันการบันทึกทับข้อมูลเดิม",
      );
      setProfileLoading(false);
      return;
    }

    setDisplayName(profile.display_name);
    setBio(profile.bio);
    setProfileLoaded(true);
    setProfileLoading(false);
  }, [user, demoMode]);

  useEffect(() => {
    if (!authLoaded) return;
    void loadProfile();
  }, [authLoaded, loadProfile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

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
      <div className="mx-auto max-w-2xl px-4 py-12">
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
              : "แก้ไขชื่อแสดงผล ดูตราผู้เชี่ยวชาญ หรือจัดการข้อมูลส่วนบุคคลตามสิทธิ์ PDPA"}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/auth/login?next=/profile" className="tw-btn-primary">
              เข้าสู่ระบบ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const expertCategoryNames = user.expertCategoryIds
    .map((id) => categories.find((c) => c.id === id)?.name_th)
    .filter((name): name is string => Boolean(name));

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pb-16 pt-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">โปรไฟล์และความเป็นส่วนตัว</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          จัดการข้อมูลสาธารณะที่แสดงต่อชุมชน และสิทธิ์ข้อมูลส่วนบุคคลตามหลัก PDPA
        </p>
      </div>

      {/* Role & Badges Summary */}
      <div className="tw-card p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-lg font-bold text-brand-800 dark:text-brand-200">
            <User className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-bold text-ink">{user.displayName}</p>
              <RoleBadge role={user.role} />
            </div>
            <p className="text-xs text-ink-muted">สิทธิ์บัญชี: {USER_ROLE_LABELS[user.role]}</p>
          </div>
        </div>

        {expertCategoryNames.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-ink-muted">หมวดหมู่ผู้เชี่ยวชาญที่รับรองแล้ว</p>
            <div className="flex flex-wrap gap-2">
              {expertCategoryNames.map((name) => (
                <VerifiedExpertBadge key={name} categoryName={name} />
              ))}
            </div>
          </div>
        )}
      </div>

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
                disabled={!profileLoaded || saving}
                required
              />
              <p className="tw-helper">TrickWise จะไม่แสดงอีเมลของคุณในหน้าสาธารณะหรือ API สาธารณะ</p>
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
                disabled={!profileLoaded || saving}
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
            disabled={saving || profileLoading || !profileLoaded}
            className="tw-btn-primary"
          >
            {saving ? "กำลังบันทึก..." : "บันทึกโปรไฟล์"}
          </button>
        </div>
      </form>

      {/* PDPA Account Deletion Zone */}
      <div className="rounded-2xl border border-rose-300/80 bg-rose-50/60 p-6 dark:border-rose-500/40 dark:bg-rose-950/30">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
          <div className="space-y-2">
            <h2 className="text-base font-bold text-rose-950 dark:text-rose-100">
              สิทธิ์การลบข้อมูลส่วนบุคคล (PDPA)
            </h2>
            <p className="text-xs leading-relaxed text-rose-900/90 dark:text-rose-200/90">
              การลบบัญชีจะลบโปรไฟล์ รีวิว หมายเหตุผู้เชี่ยวชาญ คำขอรับรอง และไฟล์หลักฐานส่วนตัวในพื้นที่จัดเก็บ{" "}
              <code className="font-mono text-[11px]">expert-evidence</code> ของคุณอย่างถาวรและไม่สามารถกู้คืนได้
              ทั้งนี้โพสต์สาธารณะ รูปภาพใน <code className="font-mono text-[11px]">post-images</code>{" "}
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
              <strong className="font-semibold">หมายเหตุสำคัญ:</strong>{" "}
              โพสต์สาธารณะ รูปภาพที่อัปโหลดใน <code className="font-mono text-[11px]">post-images</code>{" "}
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
