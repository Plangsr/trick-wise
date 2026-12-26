"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, History, Save } from "lucide-react";
import { apiFetch, formatThaiDateTime } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { RoleBadge } from "@/app/components/Badges";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import type { AdminAuditLog, SiteSettings } from "@/types/domain";

interface AuditLogRow extends AdminAuditLog {
  actor?: { id: string; display_name: string; role: string } | null;
}

export function AdminSettingsPanel() {
  const { refreshMeta } = useAppShell();
  const [form, setForm] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<{ settings: SiteSettings }>("/api/admin/settings");
    if (res.ok && res.data?.settings) {
      setForm(res.data.settings);
    } else {
      setError(res.error || "ไม่สามารถโหลดการตั้งค่าเว็บไซต์ได้");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    const res = await apiFetch<{ settings: SiteSettings }>("/api/admin/settings", {
      method: "PATCH",
      body: JSON.stringify({
        site_name: form.site_name,
        site_tagline: form.site_tagline,
        announcement_enabled: form.announcement_enabled,
        announcement_text: form.announcement_text,
        hero_title: form.hero_title,
        hero_subtitle: form.hero_subtitle,
        bayesian_m: Number(form.bayesian_m),
        hidden_gem_min_reviews: Math.floor(Number(form.hidden_gem_min_reviews)),
        hidden_gem_max_reviews: Math.floor(Number(form.hidden_gem_max_reviews)),
        hidden_gem_min_score: Number(form.hidden_gem_min_score),
        allow_new_posts: form.allow_new_posts,
        allow_expert_applications: form.allow_expert_applications,
        allow_comments: form.allow_comments,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "ไม่สามารถบันทึกการตั้งค่าได้");
      return;
    }
    if (res.data?.settings) setForm(res.data.settings);
    setNotice("บันทึกการตั้งค่าเว็บไซต์และสูตรจัดอันดับเรียบร้อยแล้ว");
    void refreshMeta();
  };

  if (loading) {
    return <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />;
  }

  return (
    <form onSubmit={handleSave} className="tw-card space-y-6 p-5 sm:p-6">
      <div>
        <h2 className="text-base font-bold text-ink">ตั้งค่าเว็บไซต์และสูตรการจัดอันดับ</h2>
        <p className="mt-1 text-xs text-ink-muted">
          เปลี่ยนแปลงข้อความหน้าแรก ประกาศด่วน และเกณฑ์คำนวณ Bayesian / Hidden Gem (เฉพาะ Admin)
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="set-site-name" className="tw-label text-xs">
            ชื่อเว็บไซต์
          </label>
          <input
            id="set-site-name"
            type="text"
            value={form.site_name}
            onChange={(e) => setForm((p) => ({ ...p, site_name: e.target.value }))}
            className="tw-input text-sm"
            required
          />
        </div>
        <div>
          <label htmlFor="set-site-tagline" className="tw-label text-xs">
            คำโปรยสั้น (Footer)
          </label>
          <input
            id="set-site-tagline"
            type="text"
            value={form.site_tagline}
            onChange={(e) => setForm((p) => ({ ...p, site_tagline: e.target.value }))}
            className="tw-input text-sm"
            required
          />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4">
        <label className="flex items-center gap-2 text-sm font-medium text-ink">
          <input
            type="checkbox"
            checked={form.announcement_enabled}
            onChange={(e) =>
              setForm((p) => ({ ...p, announcement_enabled: e.target.checked }))
            }
            className="h-4 w-4 rounded border-border-strong text-brand focus:ring-brand"
          />
          แสดงแถบประกาศด้านบนสุดของเว็บไซต์
        </label>
        <input
          type="text"
          value={form.announcement_text}
          onChange={(e) => setForm((p) => ({ ...p, announcement_text: e.target.value }))}
          placeholder="ข้อความประกาศ..."
          maxLength={400}
          className="tw-input text-sm"
        />
      </div>

      <div className="space-y-4">
        <div>
          <label htmlFor="set-hero-title" className="tw-label text-xs">
            หัวข้อหลักหน้าแรก (Hero Title)
          </label>
          <input
            id="set-hero-title"
            type="text"
            value={form.hero_title}
            onChange={(e) => setForm((p) => ({ ...p, hero_title: e.target.value }))}
            maxLength={160}
            className="tw-input text-sm"
            required
          />
        </div>
        <div>
          <label htmlFor="set-hero-subtitle" className="tw-label text-xs">
            คำอธิบายหน้าแรก (Hero Subtitle)
          </label>
          <textarea
            id="set-hero-subtitle"
            value={form.hero_subtitle}
            onChange={(e) => setForm((p) => ({ ...p, hero_subtitle: e.target.value }))}
            rows={2}
            maxLength={400}
            className="tw-input resize-y text-sm"
            required
          />
        </div>
      </div>

      <div className="border-t border-border pt-5">
        <h3 className="text-sm font-bold text-ink">พารามิเตอร์สูตรจัดอันดับ</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="set-bayesian-m" className="tw-label text-xs">
              ค่า Bayesian m
            </label>
            <input
              id="set-bayesian-m"
              type="number"
              step="0.5"
              min={1}
              max={100}
              value={form.bayesian_m}
              onChange={(e) =>
                setForm((p) => ({ ...p, bayesian_m: Number(e.target.value) }))
              }
              className="tw-input tabular-nums-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-hg-min" className="tw-label text-xs">
              Hidden Gem รีวิวต่ำสุด
            </label>
            <input
              id="set-hg-min"
              type="number"
              min={1}
              max={100}
              value={form.hidden_gem_min_reviews}
              onChange={(e) =>
                setForm((p) => ({ ...p, hidden_gem_min_reviews: Number(e.target.value) }))
              }
              className="tw-input tabular-nums-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-hg-max" className="tw-label text-xs">
              Hidden Gem รีวิวสูงสุด
            </label>
            <input
              id="set-hg-max"
              type="number"
              min={1}
              max={500}
              value={form.hidden_gem_max_reviews}
              onChange={(e) =>
                setForm((p) => ({ ...p, hidden_gem_max_reviews: Number(e.target.value) }))
              }
              className="tw-input tabular-nums-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-hg-score" className="tw-label text-xs">
              Hidden Gem คะแนนขั้นต่ำ
            </label>
            <input
              id="set-hg-score"
              type="number"
              step="0.1"
              min={1}
              max={5}
              value={form.hidden_gem_min_score}
              onChange={(e) =>
                setForm((p) => ({ ...p, hidden_gem_min_score: Number(e.target.value) }))
              }
              className="tw-input tabular-nums-mono text-sm"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border pt-5 sm:grid-cols-3">
        <label className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={form.allow_new_posts}
            onChange={(e) => setForm((p) => ({ ...p, allow_new_posts: e.target.checked }))}
            className="h-4 w-4 rounded border-border-strong text-brand focus:ring-brand"
          />
          เปิดรับโพสต์ทริกใหม่
        </label>
        <label className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={form.allow_expert_applications}
            onChange={(e) =>
              setForm((p) => ({ ...p, allow_expert_applications: e.target.checked }))
            }
            className="h-4 w-4 rounded border-border-strong text-brand focus:ring-brand"
          />
          เปิดรับสมัครผู้เชี่ยวชาญ
        </label>
        <label className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={form.allow_comments}
            onChange={(e) => setForm((p) => ({ ...p, allow_comments: e.target.checked }))}
            className="h-4 w-4 rounded border-border-strong text-brand focus:ring-brand"
          />
          เปิดรับความคิดเห็น
        </label>
      </div>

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

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className="tw-btn-primary">
          <Save className="h-4 w-4" strokeWidth={1.75} />
          {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
        </button>
      </div>
    </form>
  );
}

export function AdminAuditLogsPanel() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadLogs() {
      setLoading(true);
      const res = await apiFetch<{ logs: AuditLogRow[] }>("/api/admin/audit-logs?limit=100");
      if (!active) return;
      if (res.ok && res.data?.logs) {
        setLogs(res.data.logs);
      } else {
        setError(res.error || "ไม่สามารถโหลด Audit Log ได้");
      }
      setLoading(false);
    }
    void loadLogs();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="tw-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <History className="h-5 w-5 text-brand dark:text-brand-light" strokeWidth={1.75} />
        <h2 className="text-base font-bold text-ink">ประวัติการทำงานผู้ดูแลระบบ (Audit Log)</h2>
      </div>

      {error && (
        <p className="mb-3 text-xs text-rose-700 dark:text-rose-300">{error}</p>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-surface-muted" />
      ) : logs.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">ยังไม่มีประวัติการดำเนินการ</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-border text-ink-muted">
                <th className="py-2 pr-3 font-medium">เวลา</th>
                <th className="py-2 pr-3 font-medium">ผู้ดำเนินการ</th>
                <th className="py-2 pr-3 font-medium">คำสั่ง</th>
                <th className="py-2 pr-3 font-medium">เป้าหมาย</th>
                <th className="py-2 font-medium">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="tabular-nums-mono whitespace-nowrap py-2.5 pr-3 text-ink-muted">
                    {formatThaiDateTime(log.created_at)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-ink">
                        {log.actor?.display_name ?? "ระบบ"}
                      </span>
                      <RoleBadge role={log.actor_role} />
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-ink">{log.action}</td>
                  <td className="py-2.5 pr-3 font-mono text-ink-muted">
                    {log.target_type}
                    {log.target_id ? `:${log.target_id.slice(0, 8)}` : ""}
                  </td>
                  <td className="max-w-[260px] truncate py-2.5 font-mono text-[11px] text-ink-muted">
                    {JSON.stringify(log.metadata ?? {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
