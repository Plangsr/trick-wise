import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

function compileAndLoadTs(relPaths) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trickwise-ranking-test-"));
  fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify({ type: "commonjs" }));
  const repoRequire = createRequire(path.join(REPO_ROOT, "package.json"));
  const ts = repoRequire("typescript");

  for (const relPath of relPaths) {
    const srcPath = path.join(REPO_ROOT, relPath);
    const source = fs.readFileSync(srcPath, "utf8");
    const transpiled = ts.transpileModule(source, {
      fileName: srcPath,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        strict: true,
      },
    });
    const outPath = path.join(tmpDir, relPath.replace(/\.ts$/, ".js"));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    let code = transpiled.outputText;
    code = code.replace(/require\((["'])@\/([^"']+)\1\)/g, (_m, q, target) => {
      const targetAbs = path.join(tmpDir, target);
      let rel = path.relative(path.dirname(outPath), targetAbs).split(path.sep).join("/");
      if (!rel.startsWith(".")) rel = `./${rel}`;
      return `require(${q}${rel}${q})`;
    });
    code = code.replace(/require\((["'])([^./][^"']*)\1\)/g, (_m, q, pkg) => {
      if (pkg.startsWith("node:")) return _m;
      const resolved = repoRequire.resolve(pkg);
      return `require(${JSON.stringify(resolved)})`;
    });
    fs.writeFileSync(outPath, code, "utf8");
  }

  const tmpRequire = createRequire(path.join(tmpDir, "package.json"));
  return {
    load: (relPath) => tmpRequire(path.join(tmpDir, relPath.replace(/\.ts$/, ".js"))),
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

let loader;
let ranking;
let urlSafety;
let validation;
let constants;

const DEFAULT_SETTINGS = {
  bayesian_m: 5,
  hidden_gem_min_reviews: 2,
  hidden_gem_max_reviews: 15,
  hidden_gem_min_score: 4.2,
};

function makePost(overrides = {}) {
  const id = overrides.id ?? "11111111-1111-4111-8111-111111111111";
  return {
    id,
    topic_id: "22222222-2222-4222-8222-222222222222",
    category_id: "33333333-3333-4333-8333-333333333333",
    topicSlug: "focus",
    topicTitle: "การโฟกัส",
    categorySlug: "productivity",
    categoryName: "เพิ่มประสิทธิภาพ",
    title: "Test Trick",
    summary: "Summary text for testing ranking behavior",
    steps_markdown: "Step 1: Do something concrete and verifiable.",
    best_for: "Everyone",
    limitations: "None",
    status: "published",
    is_demo: false,
    created_at: "2026-01-10T00:00:00.000Z",
    updated_at: "2026-01-10T00:00:00.000Z",
    author: null,
    coverImageUrl: null,
    images: [],
    nicheTags: [],
    references: [],
    expertNotesCount: 0,
    stats: {
      avgPracticality: 4.0,
      avgEase: 4.0,
      reviewCount: 10,
      workedCount: 8,
      expertAvgPracticality: null,
      expertReviewCount: 0,
      referenceCount: 0,
      researchReferenceCount: 0,
      hasResearch: false,
      nicheTagStats: [],
      isDemo: false,
    },
    ...overrides,
  };
}

before(() => {
  loader = compileAndLoadTs([
    "lib/constants.ts",
    "lib/url-safety.ts",
    "lib/ranking.ts",
    "lib/validation.ts",
  ]);
  constants = loader.load("lib/constants.ts");
  urlSafety = loader.load("lib/url-safety.ts");
  ranking = loader.load("lib/ranking.ts");
  validation = loader.load("lib/validation.ts");
});

after(() => {
  loader?.cleanup();
});

describe("lib/ranking.ts", () => {
  it("computes weighted mean as 0.7 * practicality + 0.3 * ease with clamping", () => {
    assert.equal(ranking.computeWeightedPostMean(5, 3), 4.4);
    assert.equal(ranking.computeWeightedPostMean(4, 2), 3.4);
    assert.equal(ranking.computeWeightedPostMean(10, -2), 3.5); // clamped to 5 and 0
    assert.equal(ranking.computeWeightedPostMean(Number.NaN, 5), 1.5);
  });

  it("computes Bayesian weighted rating accurately and shrinks low-volume posts toward global mean", () => {
    // 0 reviews returns global mean
    assert.equal(ranking.computeBayesianScore(5.0, 0, 3.8, 5), 3.8);
    // 1 perfect review vs 50 strong reviews
    const lowVol = ranking.computeBayesianScore(5.0, 1, 3.8, 5);
    const highVol = ranking.computeBayesianScore(4.6, 50, 3.8, 5);
    assert.equal(lowVol, 4.0);
    assert.ok(highVol > lowVol, `expected highVol (${highVol}) > lowVol (${lowVol})`);
    // Exact formula check: (v/(v+m))*R + (m/(v+m))*C
    const exact = Math.round(((10 / 15) * 4.5 + (5 / 15) * 3.8) * 10000) / 10000;
    assert.equal(ranking.computeBayesianScore(4.5, 10, 3.8, 5), exact);
  });

  it("computes Wilson score lower bound conservatively", () => {
    assert.equal(ranking.computeWilsonLowerBound(0, 0), 0);
    assert.equal(ranking.computeWilsonLowerBound(0, 10), 0);
    // 1/1 should score lower than 90/100 at 95% confidence
    const oneOfOne = ranking.computeWilsonLowerBound(1, 1);
    const ninetyOfHundred = ranking.computeWilsonLowerBound(90, 100);
    assert.ok(oneOfOne > 0 && oneOfOne < 0.25, `unexpected 1/1 Wilson: ${oneOfOne}`);
    assert.ok(ninetyOfHundred > 0.8 && ninetyOfHundred < 0.9, `unexpected 90/100 Wilson: ${ninetyOfHundred}`);
    assert.ok(ninetyOfHundred > oneOfOne);
  });

  it("detects Hidden Gem posts strictly within [min, max] review counts and >= min score", () => {
    assert.equal(ranking.isHiddenGemPost({ reviewCount: 1, weightedMean: 5.0 }, DEFAULT_SETTINGS), false);
    assert.equal(ranking.isHiddenGemPost({ reviewCount: 2, weightedMean: 4.2 }, DEFAULT_SETTINGS), true);
    assert.equal(ranking.isHiddenGemPost({ reviewCount: 15, weightedMean: 4.9 }, DEFAULT_SETTINGS), true);
    assert.equal(ranking.isHiddenGemPost({ reviewCount: 16, weightedMean: 5.0 }, DEFAULT_SETTINGS), false);
    assert.equal(ranking.isHiddenGemPost({ reviewCount: 5, weightedMean: 4.19 }, DEFAULT_SETTINGS), false);
  });

  it("gives STRICTLY ZERO ranking boost from research references in metrics and majority sort", () => {
    const noRef = ranking.computePostMetrics(
      {
        avgPracticality: 4.2,
        avgEase: 3.8,
        reviewCount: 12,
        workedCount: 10,
        expertAvgPracticality: 4.0,
        expertReviewCount: 2,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [],
        isDemo: false,
      },
      DEFAULT_SETTINGS,
      3.8,
    );
    const heavyRef = ranking.computePostMetrics(
      {
        avgPracticality: 4.2,
        avgEase: 3.8,
        reviewCount: 12,
        workedCount: 10,
        expertAvgPracticality: 4.0,
        expertReviewCount: 2,
        referenceCount: 20,
        researchReferenceCount: 20,
        hasResearch: true,
        nicheTagStats: [],
        isDemo: false,
      },
      DEFAULT_SETTINGS,
      3.8,
    );
    assert.equal(heavyRef.weightedMean, noRef.weightedMean);
    assert.equal(heavyRef.bayesianScore, noRef.bayesianScore);
    assert.equal(heavyRef.wilsonLowerBound, noRef.wilsonLowerBound);
    assert.equal(heavyRef.expertAvgPracticality, noRef.expertAvgPracticality);
    assert.equal(heavyRef.isHiddenGem, noRef.isHiddenGem);

    // Lower-rated post with 15 research refs must NOT outrank higher-rated post with 0 refs in majority sort
    const postBetterNoRefs = makePost({
      id: "better",
      created_at: "2026-01-01T00:00:00.000Z",
      stats: {
        avgPracticality: 4.5,
        avgEase: 4.5,
        reviewCount: 10,
        workedCount: 9,
        expertAvgPracticality: null,
        expertReviewCount: 0,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [],
        isDemo: false,
      },
    });
    const postWorseWithRefs = makePost({
      id: "worse-with-refs",
      created_at: "2026-01-02T00:00:00.000Z",
      stats: {
        avgPracticality: 4.0,
        avgEase: 4.0,
        reviewCount: 10,
        workedCount: 8,
        expertAvgPracticality: null,
        expertReviewCount: 0,
        referenceCount: 15,
        researchReferenceCount: 15,
        hasResearch: true,
        nicheTagStats: [],
        isDemo: false,
      },
    });
    const majority = ranking.rankPosts([postWorseWithRefs, postBetterNoRefs], { sort: "majority" }, DEFAULT_SETTINGS);
    assert.equal(majority[0].id, "better");

    // In "references" sort lens, references sort applies as filter/sort only
    const byRefs = ranking.rankPosts([postBetterNoRefs, postWorseWithRefs], { sort: "references" }, DEFAULT_SETTINGS);
    assert.equal(byRefs[0].id, "worse-with-refs");
  });

  it("filters and ranks niche tags and excludes non-published posts", () => {
    const adhdTag = {
      id: "tag-adhd",
      slug: "adhd-friendly",
      label_th: "เหมาะกับคนสมาธิสั้น",
      description: "",
      sort_order: 1,
      is_active: true,
      created_at: "2026-01-01T00:00:00.000Z",
    };
    const p1 = makePost({
      id: "niche-star",
      nicheTags: [adhdTag],
      stats: {
        avgPracticality: 3.5,
        avgEase: 3.5,
        reviewCount: 20,
        workedCount: 12,
        expertAvgPracticality: null,
        expertReviewCount: 0,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [
          { nicheTagSlug: "adhd-friendly", reviewCount: 4, workedCount: 4, avgPracticality: 5.0, avgEase: 4.5 },
        ],
        isDemo: false,
      },
    });
    const p2 = makePost({
      id: "niche-weak",
      nicheTags: [adhdTag],
      stats: {
        avgPracticality: 4.8,
        avgEase: 4.8,
        reviewCount: 30,
        workedCount: 28,
        expertAvgPracticality: null,
        expertReviewCount: 0,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [
          { nicheTagSlug: "adhd-friendly", reviewCount: 4, workedCount: 1, avgPracticality: 2.0, avgEase: 2.0 },
        ],
        isDemo: false,
      },
    });
    const pOther = makePost({ id: "other-tag" });
    const pHidden = makePost({ id: "hidden-post", status: "hidden", nicheTags: [adhdTag] });

    const ranked = ranking.rankPosts(
      [p2, pOther, pHidden, p1],
      { sort: "niche", nicheTagSlug: "adhd-friendly" },
      DEFAULT_SETTINGS,
    );
    assert.deepEqual(
      ranked.map((r) => r.id),
      ["niche-star", "niche-weak"],
    );
  });

  it("ranks expert lens strictly by separate expertAvgPracticality score", () => {
    const crowdFavorite = makePost({
      id: "crowd-fav",
      stats: {
        avgPracticality: 5.0,
        avgEase: 5.0,
        reviewCount: 100,
        workedCount: 99,
        expertAvgPracticality: 2.5,
        expertReviewCount: 2,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [],
        isDemo: false,
      },
    });
    const expertFavorite = makePost({
      id: "expert-fav",
      stats: {
        avgPracticality: 3.6,
        avgEase: 3.2,
        reviewCount: 8,
        workedCount: 6,
        expertAvgPracticality: 4.8,
        expertReviewCount: 3,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [],
        isDemo: false,
      },
    });
    const noExpert = makePost({
      id: "no-expert",
      stats: {
        avgPracticality: 5.0,
        avgEase: 5.0,
        reviewCount: 50,
        workedCount: 50,
        expertAvgPracticality: null,
        expertReviewCount: 0,
        referenceCount: 0,
        researchReferenceCount: 0,
        hasResearch: false,
        nicheTagStats: [],
        isDemo: false,
      },
    });
    const ranked = ranking.rankPosts([noExpert, crowdFavorite, expertFavorite], { sort: "expert" }, DEFAULT_SETTINGS);
    assert.deepEqual(
      ranked.map((p) => p.id),
      ["expert-fav", "crowd-fav", "no-expert"],
    );
  });
});

describe("lib/url-safety.ts", () => {
  it("blocks javascript:, data:, vbscript:, file:, and credentialed URLs", () => {
    assert.equal(urlSafety.sanitizeHttpUrl("javascript:alert(1)"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("JAVASCRIPT:alert(1)"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("vbscript:msgbox(1)"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("file:///etc/passwd"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("https://user:pass@example.com/"), null);
    assert.equal(urlSafety.sanitizeHttpUrl("https://example.com/path?a=1"), "https://example.com/path?a=1");
    assert.equal(urlSafety.sanitizeHttpUrl("http://example.com/"), "http://example.com/");
  });

  it("blocks open redirects including //evil.com, /\\evil.com, and control characters", () => {
    assert.equal(urlSafety.sanitizeSafeRedirectPath("//evil.com"), "/");
    assert.equal(urlSafety.sanitizeSafeRedirectPath("/\\evil.com"), "/");
    assert.equal(urlSafety.sanitizeSafeRedirectPath("https://evil.com"), "/");
    assert.equal(urlSafety.sanitizeSafeRedirectPath("/\t/evil.com"), "/");
    assert.equal(urlSafety.sanitizeSafeRedirectPath("javascript:alert(1)"), "/");
    assert.equal(urlSafety.sanitizeSafeRedirectPath("/posts/abc?sort=niche#reviews"), "/posts/abc?sort=niche#reviews");
    assert.equal(urlSafety.sanitizeSafeRedirectPath(null, "/admin"), "/admin");
  });

  it("normalizes valid DOIs to canonical https://doi.org URLs and rejects invalid input", () => {
    assert.deepEqual(urlSafety.normalizeDoiUrl("10.1111/j.1467-9280.2006.01693.x"), {
      doi: "10.1111/j.1467-9280.2006.01693.x",
      url: "https://doi.org/10.1111/j.1467-9280.2006.01693.x",
    });
    assert.deepEqual(urlSafety.normalizeDoiUrl("doi: 10.1000/xyz123"), {
      doi: "10.1000/xyz123",
      url: "https://doi.org/10.1000/xyz123",
    });
    assert.deepEqual(urlSafety.normalizeDoiUrl("http://dx.doi.org/10.1000/xyz123"), {
      doi: "10.1000/xyz123",
      url: "https://doi.org/10.1000/xyz123",
    });
    assert.equal(urlSafety.normalizeDoiUrl("javascript:alert(1)"), null);
    assert.equal(urlSafety.normalizeDoiUrl("not-a-doi"), null);
  });

  it("validates image display URLs safely", () => {
    assert.equal(urlSafety.isSafeImageDisplayUrl("/images/hero-desk.jpg"), true);
    assert.equal(urlSafety.isSafeImageDisplayUrl("//evil.com/a.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("/\\evil.com/a.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("data:image/svg+xml,<svg/>"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("http://abc.supabase.co/storage/a.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://abc.supabase.co/storage/v1/object/public/post-images/u/a.png"), true);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c"), true);
    assert.equal(urlSafety.isSafeImageDisplayUrl("http://lh3.googleusercontent.com/a/ACg8ocTest=s96-c"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://evil.googleusercontent.com.attacker.test/a.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://avatars.githubusercontent.com/u/12345"), true);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://evil.com/pic.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://evil.com/a.supabase.co/pic.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://user:pass@abc.supabase.co/pic.png"), false);
    assert.equal(urlSafety.isSafeImageDisplayUrl("https://cdn.example.com/pic.png", { allowAnyHttps: true }), true);
  });
});

describe("lib/validation.ts", () => {
  const UUID = "11111111-1111-4111-8111-111111111111";

  it("validates adminUserActionSchema including sub_admin, suspend, and revoke_expert_domain", () => {
    const okSubAdmin = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "set_role",
      role: "sub_admin",
    });
    assert.equal(okSubAdmin.success, true);

    const missingRole = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "set_role",
    });
    assert.equal(missingRole.success, false);

    const badRole = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "set_role",
      role: "superadmin",
    });
    assert.equal(badRole.success, false);

    const okSuspend = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "suspend",
      suspend_hours: 48,
      suspend_reason: "Spam",
    });
    assert.equal(okSuspend.success, true);

    assert.equal(validation.updateProfileSchema.safeParse({}).success, false);
    assert.equal(validation.updateProfileSchema.safeParse({ display_name: "A" }).success, false);
    assert.equal(
      validation.updateProfileSchema.safeParse({ display_name: "Somchai", bio: "Learner" }).success,
      true,
    );
    assert.equal(
      validation.updateProfileSchema.safeParse({ clear_avatar: true }).success,
      true,
    );

    const missingHours = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "suspend",
    });
    assert.equal(missingHours.success, false);

    const tooManyHours = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "suspend",
      suspend_hours: 24 * 366,
    });
    assert.equal(tooManyHours.success, false);

    const missingCat = validation.adminUserActionSchema.safeParse({
      user_id: UUID,
      action: "revoke_expert_domain",
    });
    assert.equal(missingCat.success, false);
  });

  it("validates referenceItemSchema requiring url or doi for research and sanitizing unsafe URLs", () => {
    const missingUrlAndDoi = validation.referenceItemSchema.safeParse({
      ref_type: "research",
      title: "Study without links",
    });
    assert.equal(missingUrlAndDoi.success, false);

    const badJsUrl = validation.referenceItemSchema.safeParse({
      ref_type: "research",
      title: "XSS study",
      url: "javascript:alert(1)",
    });
    assert.equal(badJsUrl.success, false);

    const okDoi = validation.referenceItemSchema.safeParse({
      ref_type: "research",
      title: "Valid DOI study",
      doi: "doi: 10.1000/test123",
    });
    assert.equal(okDoi.success, true);
    assert.equal(okDoi.data.doi, "10.1000/test123");

    const okExperience = validation.referenceItemSchema.safeParse({
      ref_type: "experience",
      title: "Personal test log",
    });
    assert.equal(okExperience.success, true);
  });

  it("enforces max 5 images on createPostSchema", () => {
    assert.equal(constants.APP_LIMITS.MAX_POST_IMAGES, 5);
    const makeImg = (i) => ({ storage_path: `${UUID}/img-${i}.png`, alt_text: `img ${i}`, sort_order: i });
    const basePost = {
      topic_id: UUID,
      title: "Valid Post Title",
      summary: "This is a valid summary with enough characters.",
      steps_markdown: "1. First detailed step with at least twenty characters.",
    };

    const fiveOk = validation.createPostSchema.safeParse({
      ...basePost,
      images: [0, 1, 2, 3, 4].map(makeImg),
    });
    assert.equal(fiveOk.success, true);

    const sixRejected = validation.createPostSchema.safeParse({
      ...basePost,
      images: [0, 1, 2, 3, 4, 5].map((i) => ({
        storage_path: `${UUID}/img-${i}.png`,
        alt_text: `img ${i}`,
      })),
    });
    assert.equal(sixRejected.success, false);
  });
});
