"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Layers, Plus, Search } from "lucide-react";
import { apiFetch } from "@/app/components/api";
import { useAppShell } from "@/app/components/AppShellContext";
import { CategoryIcon } from "@/app/components/CategoryIcon";
import { ProposeTopicModal } from "@/app/components/ProposeTopicModal";
import type { PostsListPayload } from "@/app/components/types";
import type { RankedPostItem } from "@/types/domain";

export function TopicsDirectoryClient() {
  const { categories, topics, user, demoMode, refreshMeta } = useAppShell();
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [proposeOpen, setProposeOpen] = useState(false);
  const [postCountsByTopic, setPostCountsByTopic] = useState<Map<string, number>>(new Map());
  const [loadingCounts, setLoadingCounts] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadCounts() {
      setLoadingCounts(true);
      const res = await apiFetch<PostsListPayload | RankedPostItem[]>("/api/posts?limit=50");
      if (!active) return;
      const counts = new Map<string, number>();
      if (res.ok && res.data) {
        const items = Array.isArray(res.data) ? res.data : res.data.items ?? [];
        for (const post of items) {
          counts.set(post.topic_id, (counts.get(post.topic_id) ?? 0) + 1);
        }
      }
      setPostCountsByTopic(counts);
      setLoadingCounts(false);
    }
    void loadCounts();
    return () => {
      active = false;
    };
  }, []);

  const approvedTopics = useMemo(
    () => topics.filter((t) => t.status === "approved"),
    [topics],
  );

  const visibleCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => c.is_active)
      .filter((c) => !selectedCategory || c.slug === selectedCategory)
      .map((cat) => {
        const catTopics = approvedTopics
          .filter((t) => t.category_id === cat.id)
          .filter((t) => {
            if (!q) return true;
            return (
              t.title_th.toLowerCase().includes(q) ||
              t.description.toLowerCase().includes(q) ||
              cat.name_th.toLowerCase().includes(q)
            );
          });
        return { category: cat, topics: catTopics };
      })
      .filter((group) => group.topics.length > 0 || (!q && !selectedCategory));
  }, [categories, approvedTopics, search, selectedCategory]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand dark:text-brand-light">
            <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
            โครงสร้างหัวข้อเปรียบเทียบ
          </p>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">
            หัวข้อทั้งหมดใน TrickWise
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            เลือกหัวข้อที่สนใจเพื่อดูและเปรียบเทียบหลายวิธีในโจทย์เดียวกัน แยกทั้งเสียงส่วนมาก Hidden Gem และมุมมองผู้เชี่ยวชาญ
          </p>
        </div>

        <button
          type="button"
          onClick={() => setProposeOpen(true)}
          disabled={demoMode}
          title={demoMode ? "เปิดใช้งานเมื่อเชื่อมต่อฐานข้อมูล Supabase แล้ว" : undefined}
          className="tw-btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          เสนอหัวข้อใหม่
        </button>
      </div>

      {/* Filters */}
      <div className="mt-6 grid gap-3 sm:grid-cols-12">
        <div className="relative sm:col-span-7">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            strokeWidth={1.75}
          />
          <input
            id="topics-search"
            name="topics-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อหัวข้อหรือคำอธิบาย..."
            className="tw-input pl-10"
          />
        </div>
        <div className="sm:col-span-5">
          <select
            id="topics-category-filter"
            name="topics-category-filter"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="กรองตามหมวดหมู่"
            className="tw-input"
          >
            <option value="">ทุกหมวดหมู่</option>
            {categories
              .filter((c) => c.is_active)
              .map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name_th}
                </option>
              ))}
          </select>
        </div>
      </div>

      {!user && !demoMode && (
        <p className="mt-3 text-xs text-ink-muted">
          หมายเหตุ: การเสนอหัวข้อใหม่ต้อง{" "}
          <Link href="/auth/login?next=/topics" className="font-semibold text-brand hover:underline dark:text-brand-light">
            เข้าสู่ระบบ
          </Link>{" "}
          ก่อนส่งคำขอ
        </p>
      )}

      {/* Categories & Topics Grid */}
      {visibleCategories.length === 0 ? (
        <div className="tw-card mt-8 p-12 text-center">
          <p className="text-base font-semibold text-ink">ไม่พบหัวข้อที่ตรงกับคำค้นหา</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setSelectedCategory("");
            }}
            className="tw-btn-secondary mt-4"
          >
            แสดงทั้งหมด
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {visibleCategories.map(({ category, topics: catTopics }) => (
            <section key={category.id} className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-border bg-brand-soft text-brand dark:text-brand-light">
                    <CategoryIcon name={category.icon_name} className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-ink">{category.name_th}</h2>
                    {category.description && (
                      <p className="text-xs text-ink-secondary">{category.description}</p>
                    )}
                  </div>
                </div>
                <Link
                  href={`/?category=${encodeURIComponent(category.slug)}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline dark:text-brand-light"
                >
                  ดูทริกทั้งหมดในหมวดนี้
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {catTopics.map((topic) => {
                  const count = postCountsByTopic.get(topic.id) ?? topic.postCount ?? topic.post_count ?? 0;
                  return (
                    <Link
                      key={topic.id}
                      href={`/?topic=${encodeURIComponent(topic.slug)}`}
                      className="tw-card-interactive flex flex-col justify-between gap-3 p-5"
                    >
                      <div className="space-y-1.5">
                        <h3 className="text-base font-bold text-ink">{topic.title_th}</h3>
                        {topic.description && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                            {topic.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                        <span className="tabular-nums-mono font-medium text-ink-muted">
                          {loadingCounts ? "..." : `${count} ทริก`}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-brand dark:text-brand-light">
                          เปรียบเทียบอันดับ
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <ProposeTopicModal
        open={proposeOpen}
        onClose={() => setProposeOpen(false)}
        categories={categories}
        onSuccess={() => void refreshMeta()}
      />
    </div>
  );
}
