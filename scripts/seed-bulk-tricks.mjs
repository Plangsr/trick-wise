import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const SEED_DIR = path.join(REPO_ROOT, "supabase", "bulk-seed");
const DRY_RUN = process.argv.includes("--dry-run");

const CATEGORY_FILES = [
  "education.json",
  "daily-life.json",
  "work-tech.json",
  "health-fitness.json",
  "personal-finance.json",
  "language-communication.json",
];

const ALLOWED_IMAGE_PATHS = new Set([
  "/images/hero-desk.jpg",
  "/images/demo-memory.jpg",
  "/images/demo-focus.jpg",
]);

const ALLOWED_REF_TYPES = new Set(["research", "book", "article", "experience"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

function loadEnv() {
  const out = { ...process.env };
  const envPath = path.join(REPO_ROOT, ".env.local");
  if (fs.existsSync(envPath)) {
    for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const idx = line.indexOf("=");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (!out[key]) out[key] = val;
    }
  }
  return out;
}

function isSafeHttpUrl(url) {
  if (!url) return true;
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${url}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function deleteInBatches(baseUrl, headers, table, postIds) {
  for (let i = 0; i < postIds.length; i += 50) {
    const chunk = postIds.slice(i, i + 50);
    const filter = `post_id=in.(${chunk.join(",")})`;
    await fetchJson(`${baseUrl}/rest/v1/${table}?${filter}`, {
      method: "DELETE",
      headers,
    });
  }
}

async function insertInBatches(baseUrl, headers, table, rows, batchSize = 50, upsert = false) {
  const mergedHeaders = {
    ...headers,
    "Content-Type": "application/json",
    Prefer: upsert ? "resolution=merge-duplicates,return=minimal" : "return=minimal",
  };
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    await fetchJson(`${baseUrl}/rest/v1/${table}`, {
      method: "POST",
      headers: mergedHeaders,
      body: JSON.stringify(chunk),
    });
  }
}

function validateAndCollect(categoryMap, topicMap, tagMap) {
  const allItems = [];
  const seenIds = new Set();
  const seenTitles = new Set();
  const errors = [];
  const perCategory = {};

  for (const filename of CATEGORY_FILES) {
    const fullPath = path.join(SEED_DIR, filename);
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing seed file: ${filename}`);
      continue;
    }
    const items = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    if (!Array.isArray(items)) {
      errors.push(`${filename}: root must be an array`);
      continue;
    }
    const expectedSlug = filename.replace(/\.json$/, "");
    perCategory[expectedSlug] = items.length;
    if (items.length < 50) {
      errors.push(`${filename}: expected >= 50 items, got ${items.length}`);
    }

    items.forEach((item, idx) => {
      const label = `${filename}[${idx}] (${item?.id ?? "no-id"})`;
      if (!UUID_RE.test(item.id || "")) errors.push(`${label}: invalid UUID`);
      if (seenIds.has(item.id)) errors.push(`${label}: duplicate UUID`);
      seenIds.add(item.id);

      const cat = categoryMap.get(item.category_slug);
      if (!cat || item.category_slug !== expectedSlug) {
        errors.push(`${label}: invalid category_slug=${item.category_slug}`);
      }
      const topic = topicMap.get(item.topic_slug);
      if (!topic || (cat && topic.category_id !== cat.id)) {
        errors.push(`${label}: invalid topic_slug=${item.topic_slug} for ${item.category_slug}`);
      }

      const title = String(item.title || "").trim();
      if (title.length < 4 || title.length > 140) errors.push(`${label}: title length ${title.length}`);
      if (seenTitles.has(title.toLowerCase())) errors.push(`${label}: duplicate title "${title}"`);
      seenTitles.add(title.toLowerCase());

      const summary = String(item.summary || "").trim();
      if (summary.length < 10 || summary.length > 400) errors.push(`${label}: summary length ${summary.length}`);

      const steps = String(item.steps_markdown || "").trim();
      if (steps.length < 20 || steps.length > 12000) errors.push(`${label}: steps_markdown length ${steps.length}`);

      const bestFor = String(item.best_for || "").trim();
      if (bestFor.length > 500) errors.push(`${label}: best_for length ${bestFor.length}`);

      const limitations = String(item.limitations || "").trim();
      if (limitations.length > 500) errors.push(`${label}: limitations length ${limitations.length}`);

      if (EMAIL_RE.test(`${title} ${summary} ${steps} ${bestFor} ${limitations}`)) {
        errors.push(`${label}: contains email-like PII`);
      }

      if (!Array.isArray(item.niche_tag_slugs) || item.niche_tag_slugs.length < 1 || item.niche_tag_slugs.length > 5) {
        errors.push(`${label}: niche_tag_slugs must have 1..5 items`);
      } else {
        for (const slug of item.niche_tag_slugs) {
          if (!tagMap.has(slug)) errors.push(`${label}: unknown niche_tag_slug=${slug}`);
        }
      }

      if (item.image_path !== null && item.image_path !== undefined && !ALLOWED_IMAGE_PATHS.has(item.image_path)) {
        errors.push(`${label}: disallowed image_path=${item.image_path}`);
      }

      const s = item.demo_seed_stats;
      if (!s || typeof s !== "object") {
        errors.push(`${label}: missing demo_seed_stats`);
      } else {
        if (typeof s.avgPracticality !== "number" || s.avgPracticality < 1 || s.avgPracticality > 5) {
          errors.push(`${label}: avgPracticality out of range`);
        }
        if (typeof s.avgEase !== "number" || s.avgEase < 1 || s.avgEase > 5) {
          errors.push(`${label}: avgEase out of range`);
        }
        if (!Number.isInteger(s.reviewCount) || s.reviewCount < 1) {
          errors.push(`${label}: reviewCount invalid`);
        }
        if (!Number.isInteger(s.workedCount) || s.workedCount < 0 || s.workedCount > s.reviewCount) {
          errors.push(`${label}: workedCount invalid`);
        }
        if (s.expertAvgPracticality !== null && s.expertAvgPracticality !== undefined) {
          if (typeof s.expertAvgPracticality !== "number" || s.expertAvgPracticality < 1 || s.expertAvgPracticality > 5) {
            errors.push(`${label}: expertAvgPracticality invalid`);
          }
          if (!Number.isInteger(s.expertReviewCount) || s.expertReviewCount < 1) {
            errors.push(`${label}: expertReviewCount must be >= 1 when expertAvgPracticality set`);
          }
        }
        if (Array.isArray(s.nicheTagStats)) {
          for (const ns of s.nicheTagStats) {
            if (!tagMap.has(ns.nicheTagSlug)) errors.push(`${label}: nicheTagStats unknown slug=${ns.nicheTagSlug}`);
            if (!Number.isInteger(ns.reviewCount) || ns.reviewCount < 1 || ns.reviewCount > s.reviewCount) {
              errors.push(`${label}: nicheTagStats reviewCount invalid`);
            }
            if (!Number.isInteger(ns.workedCount) || ns.workedCount < 0 || ns.workedCount > ns.reviewCount) {
              errors.push(`${label}: nicheTagStats workedCount invalid`);
            }
          }
        }
      }

      if (Array.isArray(item.references)) {
        for (const ref of item.references) {
          if (!ALLOWED_REF_TYPES.has(ref.ref_type)) errors.push(`${label}: invalid ref_type=${ref.ref_type}`);
          if (!ref.title || String(ref.title).trim().length < 2 || String(ref.title).trim().length > 300) {
            errors.push(`${label}: invalid ref title`);
          }
          if (!isSafeHttpUrl(ref.url)) errors.push(`${label}: unsafe ref url`);
          if (ref.ref_type === "research" && !ref.url && !ref.doi) {
            errors.push(`${label}: research ref requires url or doi`);
          }
        }
      }

      allItems.push({ ...item, title, summary, steps_markdown: steps, best_for: bestFor, limitations });
    });
  }

  return { allItems, errors, perCategory };
}

async function main() {
  const env = loadEnv();
  const baseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!baseUrl || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment/.env.local");
  }

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

  const [cats, topics, tags, existingPosts] = await Promise.all([
    fetchJson(`${baseUrl}/rest/v1/categories?select=id,slug`, { headers }),
    fetchJson(`${baseUrl}/rest/v1/topics?select=id,category_id,slug`, { headers }),
    fetchJson(`${baseUrl}/rest/v1/niche_tags?select=id,slug`, { headers }),
    fetchJson(`${baseUrl}/rest/v1/posts?select=id,title`, { headers }),
  ]);

  const categoryMap = new Map(cats.map((c) => [c.slug, c]));
  const topicMap = new Map(topics.map((t) => [t.slug, t]));
  const tagMap = new Map(tags.map((t) => [t.slug, t]));

  const { allItems, errors, perCategory } = validateAndCollect(categoryMap, topicMap, tagMap);

  const seedIdSet = new Set(allItems.map((item) => item.id));
  const otherTitles = new Set(
    existingPosts
      .filter((p) => !seedIdSet.has(p.id))
      .map((p) => String(p.title || "").trim().toLowerCase()),
  );
  for (const item of allItems) {
    if (otherTitles.has(item.title.toLowerCase())) {
      errors.push(`${item.id}: collides with existing DB post title "${item.title}"`);
    }
  }

  console.log("PER_CATEGORY_NEW_ITEMS:", JSON.stringify(perCategory));
  console.log("TOTAL_NEW_ITEMS:", allItems.length);
  if (errors.length > 0) {
    console.error(`VALIDATION_FAILED (${errors.length} errors):`);
    for (const err of errors.slice(0, 40)) console.error(" -", err);
    process.exit(1);
  }
  console.log("VALIDATION_PASSED: 0 errors");

  if (DRY_RUN) {
    console.log("DRY_RUN: skipping database writes");
    return;
  }

  const nowMs = Date.now();
  const postRows = allItems.map((item, idx) => {
    const cat = categoryMap.get(item.category_slug);
    const topic = topicMap.get(item.topic_slug);
    const createdIso = new Date(nowMs - (idx + 1) * 90 * 60 * 1000).toISOString();
    const s = item.demo_seed_stats;
    return {
      id: item.id,
      topic_id: topic.id,
      category_id: cat.id,
      author_id: null,
      title: item.title,
      summary: item.summary,
      steps_markdown: item.steps_markdown,
      best_for: item.best_for,
      limitations: item.limitations,
      status: "published",
      moderation_note: null,
      is_demo: true,
      demo_seed_stats: {
        avgPracticality: Number(s.avgPracticality),
        avgEase: Number(s.avgEase),
        reviewCount: s.reviewCount,
        workedCount: s.workedCount,
        expertAvgPracticality: s.expertAvgPracticality ?? null,
        expertReviewCount: s.expertAvgPracticality !== null && s.expertAvgPracticality !== undefined ? s.expertReviewCount : 0,
        nicheTagStats: Array.isArray(s.nicheTagStats) ? s.nicheTagStats : [],
      },
      created_at: createdIso,
      updated_at: createdIso,
    };
  });

  const postIds = allItems.map((item) => item.id);
  await insertInBatches(baseUrl, headers, "posts", postRows, 50, true);
  console.log("UPSERTED_POSTS:", postRows.length);

  await Promise.all([
    deleteInBatches(baseUrl, headers, "post_images", postIds),
    deleteInBatches(baseUrl, headers, "post_niche_tags", postIds),
    deleteInBatches(baseUrl, headers, "post_references", postIds),
  ]);

  const imageRows = [];
  const tagRows = [];
  const refRows = [];

  for (const item of allItems) {
    if (item.image_path) {
      imageRows.push({
        post_id: item.id,
        storage_path: item.image_path,
        alt_text: item.title.slice(0, 180),
        sort_order: 0,
      });
    }
    const uniqueTagSlugs = Array.from(new Set(item.niche_tag_slugs));
    for (const slug of uniqueTagSlugs) {
      tagRows.push({ post_id: item.id, niche_tag_id: tagMap.get(slug).id });
    }
    if (Array.isArray(item.references)) {
      item.references.forEach((ref, rIdx) => {
        refRows.push({
          post_id: item.id,
          ref_type: ref.ref_type,
          title: String(ref.title).trim().slice(0, 300),
          authors: String(ref.authors || "").trim().slice(0, 300),
          publication_year: Number.isInteger(ref.publication_year) ? ref.publication_year : null,
          source_name: String(ref.source_name || "").trim().slice(0, 200),
          url: ref.url ? String(ref.url).trim().slice(0, 600) : null,
          doi: ref.doi ? String(ref.doi).trim().slice(0, 200) : null,
          notes: String(ref.notes || "").trim().slice(0, 500),
          sort_order: rIdx,
        });
      });
    }
  }

  await insertInBatches(baseUrl, headers, "post_images", imageRows, 50, false);
  await insertInBatches(baseUrl, headers, "post_niche_tags", tagRows, 100, false);
  await insertInBatches(baseUrl, headers, "post_references", refRows, 50, false);

  console.log("INSERTED_IMAGES:", imageRows.length);
  console.log("INSERTED_TAGS:", tagRows.length);
  console.log("INSERTED_REFS:", refRows.length);
  console.log("DONE");
}

main().catch((err) => {
  console.error("SEED_ERROR:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
