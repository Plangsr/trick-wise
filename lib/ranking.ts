import type {
  PostMetrics,
  PostSortMode,
  RankablePost,
  RankedPostItem,
  RankingInputStats,
  RankPostsOptions,
  SiteSettings,
} from "@/types/domain";

const PRACTICALITY_WEIGHT = 0.7;
const EASE_WEIGHT = 0.3;
const DEFAULT_GLOBAL_MEAN = 3.8;
const DEFAULT_WILSON_Z = 1.96;

function roundTo(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Weighted mean combining real-world practicality (70%) and ease of adoption (30%).
 * Citations/references intentionally carry ZERO weight in this calculation.
 */
export function computeWeightedPostMean(avgPracticality: number, avgEase: number): number {
  const p = clamp(avgPracticality, 0, 5);
  const e = clamp(avgEase, 0, 5);
  return roundTo(PRACTICALITY_WEIGHT * p + EASE_WEIGHT * e, 4);
}

/**
 * Bayesian weighted rating:
 *   WR = (v / (v + m)) * R + (m / (v + m)) * C
 * Prevents posts with 1–2 extreme reviews from jumping above consistently proven tricks.
 */
export function computeBayesianScore(
  meanRating: number,
  count: number,
  globalMean: number,
  m: number,
): number {
  const safeCount = Math.max(0, Number.isFinite(count) ? count : 0);
  const safeM = Math.max(0.01, Number.isFinite(m) ? m : 5);
  const safeMean = clamp(meanRating, 0, 5);
  const safeGlobal = clamp(globalMean, 0, 5);

  if (safeCount === 0) {
    return roundTo(safeGlobal, 4);
  }

  const score =
    (safeCount / (safeCount + safeM)) * safeMean +
    (safeM / (safeCount + safeM)) * safeGlobal;
  return roundTo(score, 4);
}

/**
 * Wilson score lower bound for a binomial proportion ("tried & worked" rate).
 * Gives a statistically conservative success rate at the chosen confidence level (default 95%, z = 1.96).
 */
export function computeWilsonLowerBound(
  workedCount: number,
  totalCount: number,
  z = DEFAULT_WILSON_Z,
): number {
  const n = Math.max(0, Number.isFinite(totalCount) ? totalCount : 0);
  if (n === 0) return 0;

  const k = clamp(workedCount, 0, n);
  const p = k / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);

  return roundTo(clamp((center - margin) / denominator, 0, 1), 4);
}

/**
 * Identifies "Hidden Gem" / niche high-signal methods:
 * still below mainstream review volume, yet scoring strongly on weighted practicality + ease.
 */
export function isHiddenGemPost(
  metrics: Pick<PostMetrics, "reviewCount" | "weightedMean">,
  settings: Pick<
    SiteSettings,
    "hidden_gem_min_reviews" | "hidden_gem_max_reviews" | "hidden_gem_min_score"
  >,
): boolean {
  return (
    metrics.reviewCount >= settings.hidden_gem_min_reviews &&
    metrics.reviewCount <= settings.hidden_gem_max_reviews &&
    metrics.weightedMean >= settings.hidden_gem_min_score
  );
}

/**
 * Computes full transparent metrics for a single post.
 * Having research/references does NOT boost weightedMean, bayesianScore, or wilsonLowerBound.
 */
export function computePostMetrics(
  input: RankingInputStats,
  settings: Pick<
    SiteSettings,
    | "bayesian_m"
    | "hidden_gem_min_reviews"
    | "hidden_gem_max_reviews"
    | "hidden_gem_min_score"
  >,
  globalMean = DEFAULT_GLOBAL_MEAN,
): PostMetrics {
  const reviewCount = Math.max(0, Math.floor(input.reviewCount));
  const workedCount = clamp(Math.floor(input.workedCount), 0, reviewCount);
  const avgPracticality = reviewCount > 0 ? roundTo(clamp(input.avgPracticality, 0, 5), 2) : 0;
  const avgEase = reviewCount > 0 ? roundTo(clamp(input.avgEase, 0, 5), 2) : 0;
  const weightedMean =
    reviewCount > 0 ? computeWeightedPostMean(avgPracticality, avgEase) : 0;
  const bayesianScore = computeBayesianScore(
    weightedMean,
    reviewCount,
    globalMean,
    Number(settings.bayesian_m),
  );
  const workedRate = reviewCount > 0 ? roundTo(workedCount / reviewCount, 4) : 0;
  const wilsonLowerBound = computeWilsonLowerBound(workedCount, reviewCount);

  const expertReviewCount = Math.max(0, Math.floor(input.expertReviewCount));
  const expertAvgPracticality =
    expertReviewCount > 0 && input.expertAvgPracticality !== null
      ? roundTo(clamp(input.expertAvgPracticality, 0, 5), 2)
      : null;

  const nicheBreakdown = input.nicheTagStats.map((stat) => {
    const nCount = Math.max(0, Math.floor(stat.reviewCount));
    const nWorked = clamp(Math.floor(stat.workedCount), 0, nCount);
    const nAvgP = nCount > 0 ? roundTo(clamp(stat.avgPracticality, 0, 5), 2) : 0;
    const nAvgE = nCount > 0 ? roundTo(clamp(stat.avgEase, 0, 5), 2) : 0;
    return {
      nicheTagSlug: stat.nicheTagSlug,
      reviewCount: nCount,
      workedCount: nWorked,
      avgPracticality: nAvgP,
      avgEase: nAvgE,
      weightedMean: nCount > 0 ? computeWeightedPostMean(nAvgP, nAvgE) : 0,
      workedRate: nCount > 0 ? roundTo(nWorked / nCount, 4) : 0,
      wilsonLowerBound: computeWilsonLowerBound(nWorked, nCount),
    };
  });

  const referenceCount = Math.max(0, Math.floor(input.referenceCount));
  const researchReferenceCount = Math.max(0, Math.floor(input.researchReferenceCount));

  const baseMetrics: PostMetrics = {
    avgPracticality,
    avgEase,
    weightedMean,
    bayesianScore,
    reviewCount,
    workedCount,
    workedRate,
    wilsonLowerBound,
    expertAvgPracticality,
    expertReviewCount,
    referenceCount,
    researchReferenceCount,
    hasResearch: input.hasResearch || researchReferenceCount > 0,
    isHiddenGem: false,
    isDemoStats: input.isDemo,
    nicheBreakdown,
  };

  baseMetrics.isHiddenGem = isHiddenGemPost(baseMetrics, settings);
  return baseMetrics;
}

/**
 * Estimates a stable global weighted mean across the supplied pool of posts.
 * Falls back to `DEFAULT_GLOBAL_MEAN` when no reviews exist yet.
 */
export function computeGlobalWeightedMean(posts: ReadonlyArray<{ stats: RankingInputStats }>): number {
  let weightedSum = 0;
  let totalReviews = 0;
  for (const post of posts) {
    if (post.stats.reviewCount <= 0) continue;
    const mean = computeWeightedPostMean(post.stats.avgPracticality, post.stats.avgEase);
    weightedSum += mean * post.stats.reviewCount;
    totalReviews += post.stats.reviewCount;
  }
  if (totalReviews === 0) return DEFAULT_GLOBAL_MEAN;
  return roundTo(weightedSum / totalReviews, 4);
}

function getNicheSortSignal(item: RankedPostItem, nicheTagSlug: string | null | undefined) {
  if (nicheTagSlug) {
    const match = item.metrics.nicheBreakdown.find(
      (entry) => entry.nicheTagSlug === nicheTagSlug && entry.reviewCount > 0,
    );
    if (match) {
      return {
        hasMatch: 1,
        score: match.weightedMean,
        wilson: match.wilsonLowerBound,
        count: match.reviewCount,
      };
    }
  }
  return {
    hasMatch: item.metrics.isHiddenGem ? 1 : 0,
    score: item.metrics.weightedMean,
    wilson: item.metrics.wilsonLowerBound,
    count: item.metrics.reviewCount,
  };
}

function compareByTimestampDesc(a: RankedPostItem, b: RankedPostItem): number {
  return Date.parse(b.created_at) - Date.parse(a.created_at);
}

/**
 * Filters, scores, and ranks TrickWise posts according to the selected lens:
 * - `majority`: Bayesian score -> Wilson lower bound -> review volume
 * - `niche`: Hidden Gems (and matching nicheTagSlug stats when selected) -> weighted mean -> Wilson
 * - `expert`: posts with expert reviews ranked by expert practicality -> expert review count -> Bayesian
 * - `references`: research reference count -> total reference count -> Bayesian (filter/sort only!)
 * - `newest`: created_at descending
 */
export function rankPosts(
  posts: ReadonlyArray<RankablePost>,
  options: RankPostsOptions,
  settings: Pick<
    SiteSettings,
    | "bayesian_m"
    | "hidden_gem_min_reviews"
    | "hidden_gem_max_reviews"
    | "hidden_gem_min_score"
  >,
): RankedPostItem[] {
  const sort: PostSortMode = options.sort ?? "majority";
  const categorySlug = options.categorySlug?.trim() || null;
  const topicSlug = options.topicSlug?.trim() || null;
  const nicheTagSlug = options.nicheTagSlug?.trim() || null;
  const hasResearch = Boolean(options.hasResearch);
  const search = options.search?.trim().toLowerCase() || null;

  const filtered = posts.filter((post) => {
    if (post.status !== "published") return false;
    if (categorySlug && post.categorySlug !== categorySlug) return false;
    if (topicSlug && post.topicSlug !== topicSlug) return false;
    if (nicheTagSlug) {
      const hasTag = post.nicheTags.some((tag) => tag.slug === nicheTagSlug);
      const hasNicheStat = post.stats.nicheTagStats.some(
        (stat) => stat.nicheTagSlug === nicheTagSlug && stat.reviewCount > 0,
      );
      if (!hasTag && !hasNicheStat) return false;
    }
    if (hasResearch && !post.stats.hasResearch && post.stats.researchReferenceCount <= 0) {
      return false;
    }
    if (search) {
      const haystack = [
        post.title,
        post.summary,
        post.topicTitle,
        post.categoryName,
        post.best_for,
        ...post.nicheTags.map((t) => t.label_th),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  const globalMean =
    options.globalMean !== undefined && Number.isFinite(options.globalMean)
      ? options.globalMean
      : computeGlobalWeightedMean(posts);

  const scored: RankedPostItem[] = filtered.map((post) => ({
    ...post,
    metrics: computePostMetrics(post.stats, settings, globalMean),
  }));

  scored.sort((a, b) => {
    switch (sort) {
      case "majority": {
        if (b.metrics.bayesianScore !== a.metrics.bayesianScore) {
          return b.metrics.bayesianScore - a.metrics.bayesianScore;
        }
        if (b.metrics.wilsonLowerBound !== a.metrics.wilsonLowerBound) {
          return b.metrics.wilsonLowerBound - a.metrics.wilsonLowerBound;
        }
        if (b.metrics.reviewCount !== a.metrics.reviewCount) {
          return b.metrics.reviewCount - a.metrics.reviewCount;
        }
        return compareByTimestampDesc(a, b);
      }
      case "niche": {
        const sigA = getNicheSortSignal(a, nicheTagSlug);
        const sigB = getNicheSortSignal(b, nicheTagSlug);
        if (sigB.hasMatch !== sigA.hasMatch) return sigB.hasMatch - sigA.hasMatch;
        if (sigB.score !== sigA.score) return sigB.score - sigA.score;
        if (sigB.wilson !== sigA.wilson) return sigB.wilson - sigA.wilson;
        if (sigA.count !== sigB.count) return sigA.count - sigB.count;
        return compareByTimestampDesc(a, b);
      }
      case "expert": {
        const hasExpA = a.metrics.expertReviewCount > 0 && a.metrics.expertAvgPracticality !== null ? 1 : 0;
        const hasExpB = b.metrics.expertReviewCount > 0 && b.metrics.expertAvgPracticality !== null ? 1 : 0;
        if (hasExpB !== hasExpA) return hasExpB - hasExpA;
        const expScoreA = a.metrics.expertAvgPracticality ?? 0;
        const expScoreB = b.metrics.expertAvgPracticality ?? 0;
        if (expScoreB !== expScoreA) return expScoreB - expScoreA;
        if (b.metrics.expertReviewCount !== a.metrics.expertReviewCount) {
          return b.metrics.expertReviewCount - a.metrics.expertReviewCount;
        }
        if (b.metrics.bayesianScore !== a.metrics.bayesianScore) {
          return b.metrics.bayesianScore - a.metrics.bayesianScore;
        }
        return compareByTimestampDesc(a, b);
      }
      case "references": {
        if (b.metrics.researchReferenceCount !== a.metrics.researchReferenceCount) {
          return b.metrics.researchReferenceCount - a.metrics.researchReferenceCount;
        }
        if (b.metrics.referenceCount !== a.metrics.referenceCount) {
          return b.metrics.referenceCount - a.metrics.referenceCount;
        }
        if (b.metrics.bayesianScore !== a.metrics.bayesianScore) {
          return b.metrics.bayesianScore - a.metrics.bayesianScore;
        }
        return compareByTimestampDesc(a, b);
      }
      case "newest":
      default:
        return compareByTimestampDesc(a, b);
    }
  });

  return scored;
}
