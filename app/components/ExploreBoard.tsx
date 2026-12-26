"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  PlusSquare,
  RotateCcw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { apiFetch, formatPercent, formatScore, formatThaiDate } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import {
  DemoPostBadge,
  HiddenGemBadge,
  ResearchBadge,
  RoleBadge,
  StarRatingDisplay,
} from "@/app/components/Badges";
import { CategoryIcon } from "@/app/components/CategoryIcon";
import { SafeImage } from "@/app/components/SafeImage";
import type { PostsListPayload } from "@/app/components/types";
import { SORT_MODE_LABELS } from "@/lib/constants";
import type { PostSortMode, RankedPostItem } from "@/types/domain";

const SORT_TABS: PostSortMode[] = ["majority", "niche", "expert", "references", "newest"];

function PostCardSkeleton() {
  return (
    <div className="tw-card animate-pulse p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <div className="h-10 w-10 shrink-0 rounded-xl bg-surface-muted" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex gap-2">
            <div className="h-5 w-20 rounded-full bg-surface-muted" />
            <div className="h-5 w-28 rounded-full bg-surface-muted" />
          </div>
          <div className="h-6 w-3/4 rounded-lg bg-surface-muted" />
          <div className="h-4 w-full rounded-lg bg-surface-muted" />
          <div className="h-4 w-2/3 rounded-lg bg-surface-muted" />
          <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
            <div className="h-12 rounded-xl bg-surface-muted" />
            <div className="h-12 rounded-xl bg-surface-muted" />
            <div className="h-12 rounded-xl bg-surface-muted" />
            <div className="h-12 rounded-xl bg-surface-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) {
    return "border-brand bg-brand text-white dark:border-brand-light dark:bg-brand-light dark:text-slate-950";
  }
  if (rank === 2) {
    return "border-slate-300 bg-slate-900 text-white dark:border-slate-600 dark:bg-slate-100 dark:text-slate-900";
  }
  if (rank === 3) {
    return "border-amber-400/80 bg-amber-100 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/70 dark:text-amber-200";
  }
  return "border-border bg-surface-muted text-ink-secondary";
}

function RankedPostCard({
  post,
  rank,
  activeSort,
  activeNicheSlug,
}: {
  post: RankedPostItem;
  rank: number;
  activeSort: PostSortMode;
  activeNicheSlug: string;
}) {
  const { metrics } = post;
  const activeNicheMatch = activeNicheSlug
    ? metrics.nicheBreakdown.find((b) => b.nicheTagSlug === activeNicheSlug && b.reviewCount > 0)
    : undefined;

  return (
    <article className="tw-card-interactive group overflow-hidden p-5 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          {/* Header row: rank + taxonomy + semantic badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`tabular-nums-mono inline-flex h-7 min-w-[2.25rem] items-center justify-center rounded-lg border px-2 text-xs font-bold ${getRankBadgeClass(rank)}`}
              aria-label={`อันดับ ${rank}`}
            >
              #{rank}
            </span>
            <Link
              href={`/?category=${encodeURIComponent(post.categorySlug)}`}
              className="tw-pill hover:border-brand-border hover:bg-brand-soft hover:text-brand-800 dark:hover:text-brand-200"
            >
              {post.categoryName}
            </Link>
            <Link
              href={`/?topic=${encodeURIComponent(post.topicSlug)}`}
              className="inline-flex items-center truncate rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              {post.topicTitle}
            </Link>
            {post.is_demo && <DemoPostBadge />}
            {metrics.isHiddenGem && <HiddenGemBadge />}
            <ResearchBadge
              hasResearch={metrics.hasResearch}
              referenceCount={metrics.referenceCount}
            />
          </div>

          {/* Post Title & Summary */}
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold leading-snug text-ink transition-colors group-hover:text-brand sm:text-xl dark:group-hover:text-brand-light">
              <Link href={`/posts/${post.id}`} className="focus-visible:outline-offset-4">
                {post.title}
              </Link>
            </h2>
            <p className="line-clamp-2 text-sm leading-relaxed text-ink-secondary">
              {post.summary}
            </p>
          </div>

          {/* Author & Metadata */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-ink-muted">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-[11px] font-bold text-brand-800 dark:text-brand-200">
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
            <span className="font-medium text-ink-secondary">
              {post.author?.display_name ??
                (post.is_demo ? "ทีมตัวอย่าง TrickWise" : "สมาชิกที่ลบบัญชีแล้ว")}
            </span>
            {post.author && <RoleBadge role={post.author.role} />}
            <span aria-hidden="true">•</span>
            <span>{formatThaiDate(post.created_at)}</span>
            {post.expertNotesCount > 0 && (
              <>
                <span aria-hidden="true">•</span>
                <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-300">
                  <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                  หมายเหตุผู้เชี่ยวชาญ {post.expertNotesCount} รายการ
                </span>
              </>
            )}
          </div>

          {/* Highlight niche-specific readout if filtering by niche tag */}
          {activeNicheMatch && (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                เฉพาะกลุ่มที่เลือก:{" "}
                <strong className="tabular-nums-mono font-semibold">
                  ใช้ได้จริง {formatScore(activeNicheMatch.avgPracticality)}
                </strong>{" "}
                •{" "}
                <strong className="tabular-nums-mono font-semibold">
                  ได้ผล {formatPercent(activeNicheMatch.workedRate)}
                </strong>{" "}
                ({activeNicheMatch.reviewCount} รีวิว)
              </span>
            </div>
          )}

          {/* Dual Score Metrics Grid */}
          <div className="grid grid-cols-2 gap-2 pt-0.5 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2">
              <p className="text-[11px] font-medium text-ink-muted">ใช้ได้จริง / ทำง่าย</p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="tabular-nums-mono text-sm font-bold text-ink">
                  {metrics.reviewCount > 0 ? formatScore(metrics.avgPracticality) : "—"}
                </span>
                <span className="text-[11px] text-ink-muted">/</span>
                <span className="tabular-nums-mono text-xs font-medium text-ink-secondary">
                  {metrics.reviewCount > 0 ? formatScore(metrics.avgEase) : "—"}
                </span>
              </div>
              {metrics.reviewCount > 0 && (
                <div className="mt-0.5">
                  <StarRatingDisplay value={metrics.avgPracticality} />
                </div>
              )}
            </div>

            <div
              className={`rounded-xl border px-3 py-2 ${
                activeSort === "majority"
                  ? "border-brand-border bg-brand-soft"
                  : "border-border bg-surface-muted/60"
              }`}
            >
              <p className="text-[11px] font-medium text-ink-muted">Bayesian ({metrics.reviewCount} รีวิว)</p>
              <p className="tabular-nums-mono mt-0.5 text-sm font-bold text-brand-800 dark:text-brand-200">
                {metrics.reviewCount > 0 ? formatScore(metrics.bayesianScore, 2) : "—"}
              </p>
              <p className="text-[10px] text-ink-muted">คะแนนเฉลี่ยถ่วงน้ำหนัก</p>
            </div>

            <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2">
              <p className="text-[11px] font-medium text-ink-muted">ลองแล้วได้ผลจริง</p>
              <p className="tabular-nums-mono mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {metrics.reviewCount > 0 ? formatPercent(metrics.workedRate) : "—"}
              </p>
              <p className="tabular-nums-mono text-[10px] text-ink-muted">
                Wilson LB {formatPercent(metrics.wilsonLowerBound)}
              </p>
            </div>

            <div
              className={`rounded-xl border px-3 py-2 ${
                activeSort === "expert"
                  ? "border-sky-300/80 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-950/50"
                  : "border-border bg-surface-muted/60"
              }`}
            >
              <p className="text-[11px] font-medium text-ink-muted">ผู้เชี่ยวชาญ</p>
              <p className="tabular-nums-mono mt-0.5 text-sm font-bold text-sky-800 dark:text-sky-200">
                {metrics.expertReviewCount > 0 && metrics.expertAvgPracticality !== null
                  ? formatScore(metrics.expertAvgPracticality)
                  : "—"}
              </p>
              <p className="tabular-nums-mono text-[10px] text-ink-muted">
                {metrics.expertReviewCount > 0
                  ? `${metrics.expertReviewCount} คนรับรอง`
                  : "ยังไม่มีรีวิวรับรอง"}
              </p>
            </div>
          </div>

          {/* Tags & Footer CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {post.nicheTags.map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex items-center rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary"
                >
                  #{tag.label_th}
                </span>
              ))}
              {metrics.referenceCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-ink-muted">
                  <BookOpenCheck className="h-3 w-3" strokeWidth={1.75} />
                  อ้างอิง {metrics.referenceCount}
                </span>
              )}
            </div>

            <Link
              href={`/posts/${post.id}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-brand transition-colors hover:text-brand-hover dark:text-brand-light dark:hover:text-brand-300"
            >
              อ่านขั้นตอน &amp; รีวิว
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
            </Link>
          </div>
        </div>

        {/* Cover Thumbnail (if provided) */}
        {post.coverImageUrl && (
          <Link
            href={`/posts/${post.id}`}
            className="block shrink-0 overflow-hidden rounded-xl border border-border bg-surface-muted md:w-52 md:self-start"
            aria-label={`ดูรายละเอียด ${post.title}`}
          >
            <div className="aspect-[16/10] w-full md:aspect-[4/3]">
              <SafeImage
                src={post.coverImageUrl}
                alt={post.images[0]?.alt_text || post.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>
          </Link>
        )}
      </div>
    </article>
  );
}

export function ExploreBoard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings, categories, topics, nicheTags } = useAppShell();
  const boardRef = useRef<HTMLElement | null>(null);

  const [categorySlug, setCategorySlug] = useState(searchParams.get("category") ?? "");
  const [topicSlug, setTopicSlug] = useState(searchParams.get("topic") ?? "");
  const [nicheTagSlug, setNicheTagSlug] = useState(searchParams.get("niche") ?? "");
  const [sort, setSort] = useState<PostSortMode>(() => {
    const param = searchParams.get("sort");
    if (param && SORT_TABS.includes(param as PostSortMode)) {
      return param as PostSortMode;
    }
    return "majority";
  });
  const [hasResearchOnly, setHasResearchOnly] = useState(searchParams.get("research") === "1");
  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get("q") ?? "");

  const [posts, setPosts] = useState<RankedPostItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Keep state aligned when navigating via URL query links (including Back button)
  useEffect(() => {
    setCategorySlug(searchParams.get("category") ?? "");
    setTopicSlug(searchParams.get("topic") ?? "");
    setNicheTagSlug(searchParams.get("niche") ?? "");
    const paramSort = searchParams.get("sort");
    if (paramSort && SORT_TABS.includes(paramSort as PostSortMode)) {
      setSort(paramSort as PostSortMode);
    } else {
      setSort("majority");
    }
    setHasResearchOnly(searchParams.get("research") === "1");
    const q = searchParams.get("q") ?? "";
    setSearchInput(q);
    setDebouncedQuery(q);
  }, [searchParams]);

  const syncUrlParams = useCallback(
    (overrides: {
      category?: string;
      topic?: string;
      niche?: string;
      sort?: PostSortMode;
      research?: boolean;
      q?: string;
    }) => {
      const nextCategory = overrides.category ?? categorySlug;
      const nextTopic = overrides.topic ?? topicSlug;
      const nextNiche = overrides.niche ?? nicheTagSlug;
      const nextSort = overrides.sort ?? sort;
      const nextResearch = overrides.research ?? hasResearchOnly;
      const nextQ = overrides.q ?? debouncedQuery;

      const params = new URLSearchParams();
      if (nextSort !== "majority") params.set("sort", nextSort);
      if (nextCategory) params.set("category", nextCategory);
      if (nextTopic) params.set("topic", nextTopic);
      if (nextNiche) params.set("niche", nextNiche);
      if (nextResearch) params.set("research", "1");
      if (nextQ) params.set("q", nextQ);

      const qs = params.toString();
      const target = qs ? `/?${qs}` : "/";
      const currentQs = searchParams.toString();
      const current = currentQs ? `/?${currentQs}` : "/";
      if (target !== current) {
        router.replace(target, { scroll: false });
      }
    },
    [
      categorySlug,
      topicSlug,
      nicheTagSlug,
      sort,
      hasResearchOnly,
      debouncedQuery,
      searchParams,
      router,
    ],
  );

  // Debounce free-text search and sync URL
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedQuery(trimmed);
      if (trimmed !== (searchParams.get("q") ?? "")) {
        syncUrlParams({ q: trimmed });
      }
    }, 280);
    return () => window.clearTimeout(handle);
  }, [searchInput, searchParams, syncUrlParams]);

  const approvedTopics = useMemo(() => {
    const filtered = topics.filter((t) => t.status === "approved");
    if (!categorySlug) return filtered;
    const cat = categories.find((c) => c.slug === categorySlug);
    if (!cat) return filtered;
    return filtered.filter((t) => t.category_id === cat.id);
  }, [topics, categories, categorySlug]);

  const PAGE_SIZE = 24;

  const fetchPosts = useCallback(
    async (offset = 0, append = false) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const params = new URLSearchParams();
      params.set("sort", sort);
      if (categorySlug) params.set("category", categorySlug);
      if (topicSlug) params.set("topic", topicSlug);
      if (nicheTagSlug) params.set("niche", nicheTagSlug);
      if (hasResearchOnly) params.set("hasResearch", "1");
      if (debouncedQuery) params.set("q", debouncedQuery);
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));

      const res = await apiFetch<PostsListPayload | RankedPostItem[]>(
        `/api/posts?${params.toString()}`,
      );

      if (!res.ok || !res.data) {
        setError(res.error || "ไม่สามารถโหลดรายการทริกได้ในขณะนี้");
        if (!append) {
          setPosts([]);
          setTotal(0);
          setHasMore(false);
        }
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      if (Array.isArray(res.data)) {
        const list = res.data;
        setPosts((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...list.filter((item) => !seen.has(item.id))];
        });
        setTotal(list.length);
        setHasMore(false);
      } else {
        const items = Array.isArray(res.data.items) ? res.data.items : [];
        const totalCount =
          typeof res.data.total === "number" ? res.data.total : items.length;
        setPosts((prev) => {
          if (!append) return items;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...items.filter((item) => !seen.has(item.id))];
        });
        setTotal(totalCount);
        setHasMore(offset + items.length < totalCount);
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [sort, categorySlug, topicSlug, nicheTagSlug, hasResearchOnly, debouncedQuery],
  );

  useEffect(() => {
    void fetchPosts(0, false);
  }, [fetchPosts]);

  const handleCategoryChange = (slug: string) => {
    setCategorySlug(slug);
    setTopicSlug("");
    syncUrlParams({ category: slug, topic: "" });
  };

  const resetFilters = () => {
    setCategorySlug("");
    setTopicSlug("");
    setNicheTagSlug("");
    setHasResearchOnly(false);
    setSearchInput("");
    setDebouncedQuery("");
    setSort("majority");
    router.replace("/", { scroll: false });
  };

  const hasActiveFilters = Boolean(
    categorySlug || topicSlug || nicheTagSlug || hasResearchOnly || debouncedQuery || sort !== "majority",
  );

  const scrollToBoard = () => {
    boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pt-10">
      {/* Compact Editorial Hero */}
      <section className="grid items-center gap-8 pb-10 lg:grid-cols-12 lg:gap-10 lg:pb-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-800 dark:text-brand-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            เปรียบเทียบด้วยข้อมูลจริง ไม่ใช่แค่กระแส
          </div>

          <h1 className="text-3xl font-bold leading-[1.2] tracking-tight text-ink sm:text-4xl lg:text-[42px]">
            {settings.hero_title}
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-ink-secondary">
            {settings.hero_subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/submit" className="tw-btn-primary px-5 py-3">
              <PlusSquare className="h-4 w-4" strokeWidth={1.75} />
              แชร์ทริกของคุณ
            </Link>
            <button type="button" onClick={scrollToBoard} className="tw-btn-secondary px-5 py-3">
              ดูอันดับทั้งหมด
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-brand dark:text-brand-light" strokeWidth={1.75} />
              Bayesian &amp; Wilson Lower Bound
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
              Hidden Gem เฉพาะกลุ่ม
            </span>
            <span className="inline-flex items-center gap-1.5">
              <BadgeCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
              แยกคะแนนผู้เชี่ยวชาญชัดเจน
            </span>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
            <div className="aspect-[16/10] w-full overflow-hidden bg-surface-muted">
              <SafeImage
                src="/images/hero-desk.jpg"
                alt="โต๊ะอ่านหนังสือและการจดบันทึกอย่างเป็นระบบสำหรับชุมชน TrickWise"
                loading="eager"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">
                  การแนบแหล่งอ้างอิงไม่เพิ่มคะแนนรีวิวอัตโนมัติ
                </p>
                <p className="truncate text-ink-muted">
                  แยกเลนส์เสียงส่วนมาก นอกกระแส และผู้เชี่ยวชาญออกจากกัน
                </p>
              </div>
              <span className="tabular-nums-mono shrink-0 rounded-full border border-border bg-surface-muted px-2.5 py-1 font-medium text-ink-secondary">
                {topics.filter((t) => t.status === "approved").length} หัวข้อ
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Explore & Ranking Board */}
      <section ref={boardRef} id="ranking-board" className="scroll-mt-20 space-y-5">
        {/* Category Pill Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label="หมวดหมู่ทริก">
          <button
            type="button"
            role="tab"
            aria-selected={categorySlug === ""}
            onClick={() => handleCategoryChange("")}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              categorySlug === ""
                ? "border-brand bg-brand text-white dark:border-brand-light dark:bg-brand-light dark:text-slate-950"
                : "border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            ทั้งหมด
          </button>
          {categories
            .filter((c) => c.is_active)
            .map((cat) => {
              const active = categorySlug === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChange(cat.slug)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "border-brand bg-brand text-white dark:border-brand-light dark:bg-brand-light dark:text-slate-950"
                      : "border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <CategoryIcon name={cat.icon_name} className="h-3.5 w-3.5 shrink-0" />
                  {cat.name_th}
                </button>
              );
            })}
        </div>

        {/* Search + Topic Selector + Research Toggle */}
        <div className="tw-card p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
              />
              <input
                id="explore-search"
                name="explore-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ค้นหาชื่อทริก หัวข้อ หรือวิธีที่ต้องการ..."
                aria-label="ค้นหาทริก"
                className="tw-input pl-10"
              />
            </div>

            <div className="md:col-span-4">
              <select
                id="explore-topic-filter"
                name="explore-topic-filter"
                value={topicSlug}
                onChange={(e) => {
                  const next = e.target.value;
                  setTopicSlug(next);
                  syncUrlParams({ topic: next });
                }}
                aria-label="เลือกหัวข้อเปรียบเทียบ"
                className="tw-input"
              >
                <option value="">ทุกหัวข้อเปรียบเทียบ</option>
                {approvedTopics.map((topic) => (
                  <option key={topic.id} value={topic.slug}>
                    {topic.title_th}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 md:col-span-3">
              <button
                type="button"
                aria-pressed={hasResearchOnly}
                onClick={() => {
                  const next = !hasResearchOnly;
                  setHasResearchOnly(next);
                  syncUrlParams({ research: next });
                }}
                className={`inline-flex h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors ${
                  hasResearchOnly
                    ? "border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-500/50 dark:bg-sky-950/60 dark:text-sky-200"
                    : "border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                }`}
              >
                <FlaskConical className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                มีงานวิจัยอ้างอิง
              </button>
            </div>
          </div>

          {/* Niche Tag Pills */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
            <span className="mr-1 text-xs font-medium text-ink-muted">เหมาะกับใคร:</span>
            {nicheTags
              .filter((t) => t.is_active)
              .map((tag) => {
                const active = nicheTagSlug === tag.slug;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active ? "" : tag.slug;
                      setNicheTagSlug(next);
                      syncUrlParams({ niche: next });
                    }}
                    className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-500/50 dark:bg-amber-900/40 dark:text-amber-200"
                        : "border-border bg-surface-muted/60 text-ink-secondary hover:border-border-strong hover:text-ink"
                    }`}
                  >
                    {tag.label_th}
                  </button>
                );
              })}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>

        {/* Ranking Lens Tabs */}
        <div className="space-y-2">
          <div
            className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border bg-surface p-1.5 no-scrollbar"
            role="tablist"
            aria-label="มุมมองการจัดอันดับ"
          >
            {SORT_TABS.map((mode) => {
              const active = sort === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSort(mode);
                    syncUrlParams({ sort: mode });
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand text-white shadow-sm dark:bg-brand-light dark:text-slate-950"
                      : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {SORT_MODE_LABELS[mode].label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
            <p>{SORT_MODE_LABELS[sort].description}</p>
            <p className="tabular-nums-mono">
              แสดง {posts.length} {total > posts.length ? `จาก ${total}` : ""} ทริก
            </p>
          </div>
        </div>

        {/* Error State */}
        {error && (
          <div className="rounded-2xl border border-rose-300/80 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
            <p className="font-semibold">เกิดข้อผิดพลาดในการโหลดข้อมูล</p>
            <p className="mt-1 text-xs opacity-90">{error}</p>
            <button type="button" onClick={() => void fetchPosts()} className="tw-btn-secondary mt-3">
              ลองใหม่อีกครั้ง
            </button>
          </div>
        )}

        {/* List / Loading Skeleton / Empty State */}
        {loading ? (
          <div className="space-y-4">
            <PostCardSkeleton />
            <PostCardSkeleton />
            <PostCardSkeleton />
          </div>
        ) : posts.length === 0 ? (
          <div className="tw-card flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted">
              <MessageSquare className="h-6 w-6" strokeWidth={1.75} />
            </span>
            <h3 className="text-lg font-bold text-ink">ยังไม่มีทริกที่ตรงกับเงื่อนไขนี้</h3>
            <p className="mt-1.5 max-w-md text-sm text-ink-secondary">
              ลองปรับหมวดหมู่ ลบคำค้นหา หรือเป็นผู้คนแรกที่แชร์เทคนิคในหัวข้อนี้ให้ชุมชนได้ลองเปรียบเทียบ
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <button type="button" onClick={resetFilters} className="tw-btn-secondary">
                  <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                  ล้างตัวกรองทั้งหมด
                </button>
              )}
              <Link href="/submit" className="tw-btn-primary">
                <PlusSquare className="h-4 w-4" strokeWidth={1.75} />
                แชร์ทริกใหม่
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post, index) => (
              <RankedPostCard
                key={post.id}
                post={post}
                rank={index + 1}
                activeSort={sort}
                activeNicheSlug={nicheTagSlug}
              />
            ))}
            {hasMore && (
              <div className="flex flex-col items-center gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => void fetchPosts(posts.length, true)}
                  disabled={loadingMore}
                  className="tw-btn-secondary px-6"
                >
                  {loadingMore
                    ? "กำลังโหลดเพิ่มเติม..."
                    : `โหลดเพิ่มเติม (เหลืออีก ${Math.max(0, total - posts.length)} ทริก)`}
                </button>
                <p className="text-xs text-ink-muted tabular-nums-mono">
                  แสดง {posts.length} จาก {total} ทริก
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
