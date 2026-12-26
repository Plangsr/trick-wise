"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  Flag,
  History,
  Layers,
  LayoutDashboard,
  Lock,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Users,
} from "lucide-react";
import { AdminAuditLogsPanel, AdminSettingsPanel } from "@/app/components/AdminSettingsLogsPanel";
import { AdminTaxonomyPanel } from "@/app/components/AdminTaxonomyPanel";
import { apiFetch, formatThaiDateTime } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { RoleBadge } from "@/app/components/Badges";
import {
  EXPERT_APPLICATION_STATUS_LABELS,
  POST_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  REPORT_TARGET_TYPE_LABELS,
  TOPIC_STATUS_LABELS,
} from "@/lib/constants";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import type {
  Category,
  ExpertApplication,
  PostRecord,
  PublicProfile,
  ReportRecord,
  Topic,
  UserRole,
} from "@/types/domain";

type AdminTab =
  | "overview"
  | "reports"
  | "topics"
  | "posts"
  | "users"
  | "experts"
  | "taxonomy"
  | "settings"
  | "logs";

interface OverviewData {
  role: UserRole;
  counts: {
    openReports: number;
    pendingTopics: number;
    publishedPosts: number;
    hiddenPosts: number;
    totalUsers: number;
    pendingExperts: number | null;
  };
  recentReports: Array<Pick<ReportRecord, "id" | "target_type" | "target_id" | "reason" | "status" | "created_at">>;
  pendingTopics: Array<Pick<Topic, "id" | "category_id" | "slug" | "title_th" | "status" | "created_at">>;
}

interface ReportRow extends ReportRecord {
  reporter?: { id: string; display_name: string; role: string } | null;
}

interface TopicRow extends Topic {
  category?: { id: string; slug: string; name_th: string } | null;
  proposer?: { id: string; display_name: string } | null;
  post_count?: number;
}

interface PostRow extends Pick<PostRecord, "id" | "topic_id" | "category_id" | "author_id" | "title" | "summary" | "status" | "moderation_note" | "is_demo" | "created_at"> {
  category?: Pick<Category, "id" | "slug" | "name_th"> | null;
  topic?: Pick<Topic, "id" | "slug" | "title_th"> | null;
  author?: { id: string; display_name: string; role: string } | null;
}

interface UserRow extends PublicProfile {
  expert_domains?: Array<{ category_id: string; slug: string; name_th: string; granted_at: string }>;
}

interface ExpertAppRow extends ExpertApplication {
  evidence_count?: number;
}

function isActiveSuspension(suspendedUntil: string | null | undefined): boolean {
  if (!suspendedUntil) return false;
  const ms = new Date(suspendedUntil).getTime();
  return Number.isFinite(ms) && ms > Date.now();
}

export function AdminDashboardClient() {
  const { user, authLoaded, demoMode, refreshMeta, refreshUser } = useAppShell();
  const isAdmin = user?.role === "admin";
  const isStaff = user?.role === "admin" || user?.role === "sub_admin";

  const [tab, setTab] = useState<AdminTab>("overview");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [mergeTargets, setMergeTargets] = useState<Map<string, string>>(new Map());
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [postQuery, setPostQuery] = useState("");
  const [postStatusFilter, setPostStatusFilter] = useState("");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [expertApps, setExpertApps] = useState<ExpertAppRow[]>([]);
  const [evidenceLinks, setEvidenceLinks] = useState<
    Record<string, Array<{ name: string; signedUrl: string; expiresIn: number }>>
  >({});
  const [loadingEvidenceId, setLoadingEvidenceId] = useState<string | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);

  const postQueryRef = useRef(postQuery);
  const postStatusRef = useRef(postStatusFilter);
  const userQueryRef = useRef(userQuery);
  postQueryRef.current = postQuery;
  postStatusRef.current = postStatusFilter;
  userQueryRef.current = userQuery;

  const loadTabData = useCallback(
    async (
      targetTab: AdminTab,
      opts?: { postQ?: string; postStatus?: string; userQ?: string },
    ) => {
      setLoadingTab(true);
      setError(null);
      if (targetTab === "overview") {
        const res = await apiFetch<OverviewData>("/api/admin/overview");
        if (res.ok && res.data) setOverview(res.data);
        else setError(res.error || "ไม่สามารถโหลดภาพรวมได้");
      } else if (targetTab === "reports") {
        const res = await apiFetch<{ reports: ReportRow[] }>("/api/admin/reports");
        if (res.ok && res.data) setReports(res.data.reports);
        else setError(res.error || "ไม่สามารถโหลดรายการรายงานได้");
      } else if (targetTab === "topics") {
        const res = await apiFetch<{ topics: TopicRow[] }>("/api/admin/topics");
        if (res.ok && res.data) setTopics(res.data.topics);
        else setError(res.error || "ไม่สามารถโหลดรายการหัวข้อได้");
      } else if (targetTab === "posts") {
        const params = new URLSearchParams();
        const pq = (opts?.postQ ?? postQueryRef.current).trim();
        const ps = opts?.postStatus ?? postStatusRef.current;
        if (pq) params.set("q", pq);
        if (ps) params.set("status", ps);
        const qs = params.toString();
        const url = qs ? `/api/admin/posts?${qs}` : "/api/admin/posts";
        const res = await apiFetch<{ posts: PostRow[] }>(url);
        if (res.ok && res.data) setPosts(res.data.posts);
        else setError(res.error || "ไม่สามารถโหลดรายการโพสต์ได้");
      } else if (targetTab === "users") {
        const params = new URLSearchParams();
        const uq = (opts?.userQ ?? userQueryRef.current).trim();
        if (uq) params.set("q", uq);
        const qs = params.toString();
        const url = qs ? `/api/admin/users?${qs}` : "/api/admin/users";
        const res = await apiFetch<{ users: UserRow[] }>(url);
        if (res.ok && res.data) setUsers(res.data.users);
        else setError(res.error || "ไม่สามารถโหลดรายชื่อสมาชิกได้");
      } else if (targetTab === "experts") {
        const res = await apiFetch<{ applications: ExpertAppRow[] }>("/api/admin/experts");
        if (res.ok && res.data) setExpertApps(res.data.applications);
        else setError(res.error || "ไม่สามารถโหลดคำขอรับรองผู้เชี่ยวชาญได้");
      }
      setLoadingTab(false);
    },
    [],
  );

  useEffect(() => {
    if (!authLoaded || !isStaff || demoMode) return;
    if (
      !isAdmin &&
      (tab === "experts" || tab === "taxonomy" || tab === "settings" || tab === "logs")
    ) {
      setTab("overview");
      return;
    }
    void loadTabData(tab);
  }, [authLoaded, isStaff, isAdmin, demoMode, tab, loadTabData]);

  const handleReportAction = async (reportId: string, action: "resolve" | "dismiss") => {
    setNotice(null);
    setError(null);
    const res = await apiFetch("/api/admin/reports", {
      method: "PATCH",
      body: JSON.stringify({ report_id: reportId, action }),
    });
    if (!res.ok) {
      setError(res.error || "ดำเนินการกับรายงานไม่สำเร็จ");
      return;
    }
    setNotice(action === "resolve" ? "ปิดรายงานเรียบร้อยแล้ว" : "ยกคำร้องเรียบร้อยแล้ว");
    void loadTabData("reports");
  };

  const handleTopicAction = async (
    topicId: string,
    action: "approve" | "reject" | "merge",
  ) => {
    setNotice(null);
    setError(null);
    const mergedIntoId = action === "merge" ? mergeTargets.get(topicId) ?? null : null;
    if (action === "merge" && !mergedIntoId) {
      setError("กรุณาเลือกหัวข้อปลายทางก่อนกดรวมหัวข้อ");
      return;
    }
    const res = await apiFetch<{ migratedPostsCount?: number }>("/api/admin/topics", {
      method: "PATCH",
      body: JSON.stringify({
        topic_id: topicId,
        action,
        merged_into_id: mergedIntoId,
      }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถจัดการหัวข้อได้");
      return;
    }
    setNotice(
      action === "merge"
        ? `รวมหัวข้อเรียบร้อยแล้ว (ย้ายโพสต์ ${res.data?.migratedPostsCount ?? 0} รายการ)`
        : action === "approve"
          ? "อนุมัติหัวข้อแล้ว"
          : "ปฏิเสธหัวข้อแล้ว",
    );
    void loadTabData("topics");
    void refreshMeta();
  };

  const handlePostAction = async (postId: string, action: "publish" | "hide" | "remove") => {
    setNotice(null);
    setError(null);
    const res = await apiFetch("/api/admin/posts", {
      method: "PATCH",
      body: JSON.stringify({ post_id: postId, action }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถปรับสถานะโพสต์ได้");
      return;
    }
    setNotice("ปรับสถานะโพสต์เรียบร้อยแล้ว");
    void loadTabData("posts");
  };

  const handleUserAction = async (
    userId: string,
    action: "ban" | "unban" | "suspend" | "set_role" | "revoke_expert_domain",
    extra?: { role?: UserRole; suspend_hours?: number; category_id?: string },
  ) => {
    setNotice(null);
    setError(null);
    const res = await apiFetch("/api/admin/users", {
      method: "PATCH",
      body: JSON.stringify({ user_id: userId, action, ...extra }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถจัดการบัญชีสมาชิกได้");
      return;
    }
    setNotice("อัปเดตสถานะสมาชิกเรียบร้อยแล้ว");
    void loadTabData("users");
    if (extra?.role || action === "revoke_expert_domain") {
      void refreshUser();
    }
  };

  const handleExpertAction = async (
    applicationId: string,
    action: "approve" | "reject" | "revoke",
  ) => {
    setNotice(null);
    setError(null);
    const res = await apiFetch("/api/admin/experts", {
      method: "PATCH",
      body: JSON.stringify({ application_id: applicationId, action }),
    });
    if (!res.ok) {
      setError(res.error || "ไม่สามารถพิจารณาคำขอรับรองได้");
      return;
    }
    setNotice(
      action === "approve"
        ? "อนุมัติสิทธิ์ผู้เชี่ยวชาญเรียบร้อยแล้ว"
        : action === "revoke"
          ? "เพิกถอนสิทธิ์ผู้เชี่ยวชาญแล้ว"
          : "ปฏิเสธคำขอเรียบร้อยแล้ว",
    );
    void loadTabData("experts");
    void refreshUser();
  };

  const loadSignedEvidence = async (applicationId: string) => {
    setLoadingEvidenceId(applicationId);
    setError(null);
    const res = await apiFetch<{
      files: Array<{ name: string; signedUrl: string; expiresIn: number }>;
    }>(`/api/admin/experts/${encodeURIComponent(applicationId)}/evidence`);
    setLoadingEvidenceId(null);
    if (!res.ok || !res.data) {
      setError(res.error || "ไม่สามารถสร้างลิงก์หลักฐานชั่วคราวได้");
      return;
    }
    setEvidenceLinks((prev) => ({ ...prev, [applicationId]: res.data?.files ?? [] }));
  };

  if (!authLoaded) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (!user || !isStaff) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="tw-card p-8 text-center">
          <Lock className="mx-auto h-10 w-10 text-rose-500" strokeWidth={1.75} />
          <h1 className="mt-4 text-xl font-bold text-ink">เฉพาะผู้ดูแลระบบเท่านั้น</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            {demoMode
              ? "ขณะนี้อยู่ในโหมดสาธิต UI หน้าผู้ดูแลระบบจะเปิดใช้งานเมื่อเชื่อมต่อ Supabase และเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์"
              : "หน้านี้จำกัดเฉพาะบัญชีผู้ดูแลรอง (Sub-Admin) และผู้ดูแลระบบหลัก (Admin) เท่านั้น"}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {!user && (
              <Link href="/auth/login?next=/admin" className="tw-btn-primary">
                เข้าสู่ระบบ
              </Link>
            )}
            <Link href="/" className="tw-btn-secondary">
              กลับหน้าแรก
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: "overview", label: "ภาพรวม", icon: LayoutDashboard },
    { id: "reports", label: "รายงาน", icon: Flag },
    { id: "topics", label: "หัวข้อที่เสนอ", icon: Layers },
    { id: "posts", label: "โพสต์", icon: FileText },
    { id: "users", label: "สมาชิก", icon: Users },
    { id: "experts", label: "ผู้เชี่ยวชาญ", icon: BadgeCheck, adminOnly: true },
    { id: "taxonomy", label: "หมวดหมู่ & แท็ก", icon: Tag, adminOnly: true },
    { id: "settings", label: "ตั้งค่า & สูตรอันดับ", icon: Settings, adminOnly: true },
    { id: "logs", label: "Audit Log", icon: History, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((item) => !item.adminOnly || isAdmin);
  const approvedTopicsForMerge = topics.filter((t) => t.status === "approved");

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand dark:text-brand-light" strokeWidth={1.75} />
            <h1 className="text-2xl font-bold text-ink">
              {isAdmin ? "Admin Console" : "Sub-Admin Moderation Panel"}
            </h1>
            <RoleBadge role={user.role} />
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            การตรวจสอบสิทธิ์และประวัติการดำเนินการทั้งหมดบังคับใช้ฝั่งเซิร์ฟเวอร์แบบ fail-closed
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        className="mt-5 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border bg-surface p-1.5 no-scrollbar"
        role="tablist"
        aria-label="เมนูผู้ดูแลระบบ"
      >
        {visibleTabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(item.id);
                setNotice(null);
                setError(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? "bg-brand text-white dark:bg-brand-light dark:text-slate-950"
                  : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      )}

      <div className="mt-6">
        {tab === "taxonomy" && isAdmin ? (
          <AdminTaxonomyPanel />
        ) : tab === "settings" && isAdmin ? (
          <AdminSettingsPanel />
        ) : tab === "logs" && isAdmin ? (
          <AdminAuditLogsPanel />
        ) : loadingTab ? (
          <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
        ) : tab === "overview" && overview ? (
          <div className="space-y-6">
            <div className={`grid gap-4 sm:grid-cols-2 ${isAdmin ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
              <div className="tw-card p-4">
                <p className="text-xs text-ink-muted">รายงานรอตรวจ</p>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
                  {overview.counts.openReports}
                </p>
              </div>
              <div className="tw-card p-4">
                <p className="text-xs text-ink-muted">หัวข้อรออนุมัติ</p>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                  {overview.counts.pendingTopics}
                </p>
              </div>
              <div className="tw-card p-4">
                <p className="text-xs text-ink-muted">โพสต์เผยแพร่</p>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-brand dark:text-brand-light">
                  {overview.counts.publishedPosts}
                </p>
              </div>
              <div className="tw-card p-4">
                <p className="text-xs text-ink-muted">โพสต์ที่ซ่อนอยู่</p>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-ink">
                  {overview.counts.hiddenPosts}
                </p>
              </div>
              <div className="tw-card p-4">
                <p className="text-xs text-ink-muted">สมาชิกทั้งหมด</p>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-ink">
                  {overview.counts.totalUsers}
                </p>
              </div>
              {isAdmin && (
                <div className="tw-card p-4">
                  <p className="text-xs text-ink-muted">คำขอผู้เชี่ยวชาญรอตรวจ</p>
                  <p className="tabular-nums-mono mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                    {overview.counts.pendingExperts ?? 0}
                  </p>
                </div>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="tw-card p-5">
                <h2 className="text-sm font-bold text-ink">รายงานล่าสุดที่รอตรวจสอบ</h2>
                {overview.recentReports.length === 0 ? (
                  <p className="mt-3 text-xs text-ink-muted">ไม่มีรายงานค้างตรวจสอบ</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border text-xs">
                    {overview.recentReports.map((rep) => (
                      <li key={rep.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{rep.reason}</p>
                          <p className="text-ink-muted">
                            {REPORT_TARGET_TYPE_LABELS[rep.target_type]} • {formatThaiDateTime(rep.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab("reports")}
                          className="tw-btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          เปิดดู
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="tw-card p-5">
                <h2 className="text-sm font-bold text-ink">หัวข้อที่เสนอเข้ามาล่าสุด</h2>
                {overview.pendingTopics.length === 0 ? (
                  <p className="mt-3 text-xs text-ink-muted">ไม่มีหัวข้อรออนุมัติ</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border text-xs">
                    {overview.pendingTopics.map((topic) => (
                      <li key={topic.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{topic.title_th}</p>
                          <p className="font-mono text-ink-muted">{topic.slug}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab("topics")}
                          className="tw-btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          ตรวจสอบ
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : tab === "reports" ? (
          <div className="tw-card overflow-x-auto p-5">
            <h2 className="mb-4 text-base font-bold text-ink">รายการแจ้งรายงาน ({reports.length})</h2>
            {reports.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-muted">ไม่มีรายการรายงาน</p>
            ) : (
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-ink-muted">
                    <th className="py-2 pr-3 font-medium">เป้าหมาย</th>
                    <th className="py-2 pr-3 font-medium">เหตุผล / รายละเอียด</th>
                    <th className="py-2 pr-3 font-medium">ผู้แจ้ง</th>
                    <th className="py-2 pr-3 font-medium">สถานะ</th>
                    <th className="py-2 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {reports.map((rep) => (
                    <tr key={rep.id}>
                      <td className="max-w-[220px] py-3 pr-3 font-medium text-ink">
                        <div>{REPORT_TARGET_TYPE_LABELS[rep.target_type]}</div>
                        {rep.target_preview && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] font-normal text-ink-secondary">
                            {rep.target_preview}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] text-ink-muted">
                            {rep.target_id.slice(0, 8)}
                          </span>
                          {rep.post_id && (
                            <Link
                              href={`/posts/${rep.post_id}`}
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand hover:underline dark:text-brand-light"
                            >
                              เปิดดูโพสต์
                              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                            </Link>
                          )}
                        </div>
                      </td>
                      <td className="max-w-xs py-3 pr-3">
                        <p className="font-medium text-ink">{rep.reason}</p>
                        {rep.details && <p className="mt-0.5 text-ink-secondary">{rep.details}</p>}
                      </td>
                      <td className="py-3 pr-3 text-ink-secondary">
                        {rep.reporter?.display_name ?? "สมาชิก"}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                          {REPORT_STATUS_LABELS[rep.status]}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {rep.status === "open" ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleReportAction(rep.id, "resolve")}
                              className="tw-btn-primary px-2.5 py-1 text-[11px]"
                            >
                              ดำเนินการแล้ว
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReportAction(rep.id, "dismiss")}
                              className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                            >
                              ยกคำร้อง
                            </button>
                          </div>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : tab === "topics" ? (
          <div className="tw-card space-y-4 p-5">
            <h2 className="text-base font-bold text-ink">จัดการหัวข้อเปรียบเทียบ ({topics.length})</h2>
            <div className="space-y-3">
              {topics.map((topic) => (
                <div
                  key={topic.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/35 p-4 text-xs lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{topic.title_th}</span>
                      <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px]">
                        {TOPIC_STATUS_LABELS[topic.status]}
                      </span>
                      <span className="tabular-nums-mono text-[10px] text-ink-muted">
                        {topic.post_count ?? 0} โพสต์
                      </span>
                    </div>
                    <p className="text-ink-muted">
                      {topic.category?.name_th ?? "หมวด"} •{" "}
                      <span className="font-mono">{topic.slug}</span>
                      {topic.proposer ? ` • เสนอโดย ${topic.proposer.display_name}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {topic.status !== "approved" && (
                      <button
                        type="button"
                        onClick={() => handleTopicAction(topic.id, "approve")}
                        className="tw-btn-primary px-2.5 py-1.5 text-[11px]"
                      >
                        อนุมัติ
                      </button>
                    )}
                    {topic.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => handleTopicAction(topic.id, "reject")}
                        className="tw-btn-secondary px-2.5 py-1.5 text-[11px]"
                      >
                        ปฏิเสธ
                      </button>
                    )}
                    {topic.status !== "merged" && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={mergeTargets.get(topic.id) ?? ""}
                          onChange={(e) =>
                            setMergeTargets((prev) => {
                              const next = new Map(prev);
                              next.set(topic.id, e.target.value);
                              return next;
                            })
                          }
                          aria-label={`เลือกหัวข้อปลายทางสำหรับรวม ${topic.title_th}`}
                          className="tw-input max-w-[180px] py-1 text-[11px]"
                        >
                          <option value="">รวมเข้าหัวข้อ...</option>
                          {approvedTopicsForMerge
                            .filter((t) => t.id !== topic.id)
                            .map((target) => (
                              <option key={target.id} value={target.id}>
                                {target.title_th}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleTopicAction(topic.id, "merge")}
                          className="tw-btn-secondary px-2.5 py-1.5 text-[11px]"
                        >
                          รวม
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === "posts" ? (
          <div className="tw-card overflow-x-auto p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-ink">จัดการโพสต์ทริก ({posts.length})</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadTabData("posts", { postQ: postQuery, postStatus: postStatusFilter });
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                    strokeWidth={1.75}
                  />
                  <input
                    id="admin-posts-search"
                    name="admin-posts-search"
                    type="search"
                    value={postQuery}
                    onChange={(e) => setPostQuery(e.target.value)}
                    placeholder="ค้นหาชื่อทริก..."
                    className="tw-input w-48 py-1.5 pl-8 text-xs"
                  />
                </div>
                <select
                  id="admin-posts-status"
                  name="admin-posts-status"
                  value={postStatusFilter}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setPostStatusFilter(nextStatus);
                    void loadTabData("posts", { postQ: postQuery, postStatus: nextStatus });
                  }}
                  aria-label="กรองสถานะโพสต์"
                  className="tw-input w-36 py-1.5 text-xs"
                >
                  <option value="">ทุกสถานะ</option>
                  <option value="published">เผยแพร่</option>
                  <option value="hidden">ซ่อนชั่วคราว</option>
                  <option value="removed">ลบแล้ว</option>
                </select>
                <button type="submit" className="tw-btn-secondary py-1.5 text-xs">
                  ค้นหา
                </button>
              </form>
            </div>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="py-2 pr-3 font-medium">ชื่อทริก</th>
                  <th className="py-2 pr-3 font-medium">หมวด / หัวข้อ</th>
                  <th className="py-2 pr-3 font-medium">ผู้โพสต์</th>
                  <th className="py-2 pr-3 font-medium">สถานะ</th>
                  <th className="py-2 text-right font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {posts.map((post) => (
                  <tr key={post.id}>
                    <td className="max-w-xs py-3 pr-3">
                      <Link
                        href={`/posts/${post.id}`}
                        className="font-semibold text-ink hover:text-brand dark:hover:text-brand-light"
                      >
                        {post.title}
                      </Link>
                    </td>
                    <td className="py-3 pr-3 text-ink-secondary">
                      {post.category?.name_th} / {post.topic?.title_th}
                    </td>
                    <td className="py-3 pr-3 text-ink-secondary">
                      {post.author?.display_name ??
                        (post.is_demo ? "ตัวอย่าง" : "สมาชิกที่ลบบัญชีแล้ว")}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                        {POST_STATUS_LABELS[post.status]}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {post.status !== "published" && (
                          <button
                            type="button"
                            onClick={() => handlePostAction(post.id, "publish")}
                            className="tw-btn-primary px-2.5 py-1 text-[11px]"
                          >
                            เผยแพร่
                          </button>
                        )}
                        {post.status !== "hidden" && (
                          <button
                            type="button"
                            onClick={() => handlePostAction(post.id, "hide")}
                            className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            ซ่อน
                          </button>
                        )}
                        {post.status !== "removed" && (
                          <button
                            type="button"
                            onClick={() => handlePostAction(post.id, "remove")}
                            className="tw-btn-danger px-2.5 py-1 text-[11px]"
                          >
                            ลบออก
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === "users" ? (
          <div className="tw-card overflow-x-auto p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-ink">
                จัดการสมาชิก ({users.length})
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadTabData("users", { userQ: userQuery });
                }}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                    strokeWidth={1.75}
                  />
                  <input
                    id="admin-users-search"
                    name="admin-users-search"
                    type="search"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="ค้นหาชื่อแสดงผลหรือ ID..."
                    className="tw-input w-52 py-1.5 pl-8 text-xs"
                  />
                </div>
                <button type="submit" className="tw-btn-secondary py-1.5 text-xs">
                  ค้นหา
                </button>
              </form>
            </div>
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="py-2 pr-3 font-medium">ชื่อแสดงผล</th>
                  <th className="py-2 pr-3 font-medium">บทบาท</th>
                  <th className="py-2 pr-3 font-medium">สถานะ</th>
                  <th className="py-2 text-right font-medium">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((row) => {
                  const isSelf = row.id === user.id;
                  const subAdminCanManage = row.role === "user";
                  return (
                    <tr key={row.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-ink">{row.display_name}</p>
                        {row.expert_domains && row.expert_domains.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {row.expert_domains.map((dom) => (
                              <span
                                key={dom.category_id}
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                              >
                                {dom.name_th}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUserAction(row.id, "revoke_expert_domain", {
                                        category_id: dom.category_id,
                                      })
                                    }
                                    className="text-rose-600 hover:underline"
                                    aria-label={`เพิกถอน ${dom.name_th}`}
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {isAdmin && !isSelf ? (
                          <select
                            value={row.role}
                            onChange={(e) =>
                              handleUserAction(row.id, "set_role", {
                                role: e.target.value as UserRole,
                              })
                            }
                            aria-label={`บทบาทของ ${row.display_name}`}
                            className="tw-input max-w-[140px] py-1 text-[11px]"
                          >
                            <option value="user">user</option>
                            <option value="sub_admin">sub_admin</option>
                            <option value="admin">admin</option>
                          </select>
                        ) : (
                          <span className="font-mono text-ink-secondary">{row.role}</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {row.is_banned ? (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                            ถูกแบน
                          </span>
                        ) : isActiveSuspension(row.suspended_until) ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                            ระงับชั่วคราว
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                            ปกติ
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {isSelf ? (
                          <span className="text-ink-muted">บัญชีของคุณ</span>
                        ) : isAdmin || subAdminCanManage ? (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {!row.is_banned && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUserAction(row.id, "suspend", { suspend_hours: 24 })
                                  }
                                  className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                                >
                                  ระงับ 24 ชม.
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUserAction(row.id, "ban")}
                                  className="tw-btn-danger px-2.5 py-1 text-[11px]"
                                >
                                  แบน
                                </button>
                              </>
                            )}
                            {(row.is_banned || isActiveSuspension(row.suspended_until)) && (
                              <button
                                type="button"
                                onClick={() => handleUserAction(row.id, "unban")}
                                className="tw-btn-primary px-2.5 py-1 text-[11px]"
                              >
                                ปลดแบน
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-ink-muted">จำกัดเฉพาะ Admin</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : tab === "experts" && isAdmin ? (
          <div className="space-y-4">
            {expertApps.length === 0 ? (
              <div className="tw-card p-10 text-center text-sm text-ink-muted">
                ยังไม่มีคำขอรับรองผู้เชี่ยวชาญ
              </div>
            ) : (
              expertApps.map((app) => {
                const portfolioHref = sanitizeHttpUrl(app.portfolio_url);
                const signedFiles = evidenceLinks[app.id];
                return (
                  <div key={app.id} className="tw-card space-y-3 p-5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">
                            {app.applicant?.display_name ?? "สมาชิก"}
                          </span>
                          <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium">
                            {app.category?.name_th ?? "หมวด"}
                          </span>
                          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:text-brand-200">
                            {EXPERT_APPLICATION_STATUS_LABELS[app.status]}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-ink">{app.headline}</p>
                        <p className="text-ink-muted">{formatThaiDateTime(app.created_at)}</p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {app.status !== "approved" && (
                          <button
                            type="button"
                            onClick={() => handleExpertAction(app.id, "approve")}
                            className="tw-btn-primary px-3 py-1.5 text-[11px]"
                          >
                            อนุมัติ
                          </button>
                        )}
                        {app.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => handleExpertAction(app.id, "reject")}
                            className="tw-btn-secondary px-3 py-1.5 text-[11px]"
                          >
                            ปฏิเสธ
                          </button>
                        )}
                        {app.status === "approved" && (
                          <button
                            type="button"
                            onClick={() => handleExpertAction(app.id, "revoke")}
                            className="tw-btn-danger px-3 py-1.5 text-[11px]"
                          >
                            เพิกถอนสิทธิ์
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="whitespace-pre-wrap rounded-xl bg-surface-muted/50 p-3 leading-relaxed text-ink-secondary">
                      {app.credentials_summary}
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      {portfolioHref && (
                        <a
                          href={portfolioHref}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-300"
                        >
                          เปิดดูผลงาน
                          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
                      )}

                      {(app.evidence_count ?? app.evidence_paths?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          disabled={loadingEvidenceId === app.id}
                          onClick={() => loadSignedEvidence(app.id)}
                          className="tw-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {loadingEvidenceId === app.id
                            ? "กำลังสร้างลิงก์..."
                            : `ขอดูไฟล์หลักฐาน (${app.evidence_count ?? app.evidence_paths?.length ?? 0} ไฟล์ • 60 วิ)`}
                        </button>
                      )}
                    </div>

                    {signedFiles && signedFiles.length > 0 && (
                      <div className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-3 dark:border-amber-500/40 dark:bg-amber-950/40">
                        <p className="mb-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                          ลิงก์ชั่วคราวหมดอายุใน 60 วินาที (บันทึกใน Audit Log แล้ว)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {signedFiles.map((file) => {
                            const safeHref = sanitizeHttpUrl(file.signedUrl);
                            if (!safeHref) return null;
                            return (
                              <a
                                key={file.name}
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-brand"
                              >
                                <FileText className="h-3 w-3" strokeWidth={1.75} />
                                {file.name}
                                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
