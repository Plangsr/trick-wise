import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (entry.isFile() && predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRel(absPath) {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/");
}

/**
 * Extracts the body of each exported HTTP handler function (GET/POST/PATCH/PUT/DELETE)
 * using brace matching so RBAC assertions check the exact handler scope.
 */
function extractExportedHandlers(source) {
  const handlers = new Map();
  const re = /export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\s*\(/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    const method = match[1];
    const openBraceIdx = source.indexOf("{", match.index);
    if (openBraceIdx === -1) continue;
    let depth = 0;
    let i = openBraceIdx;
    for (; i < source.length; i += 1) {
      if (source[i] === "{") depth += 1;
      else if (source[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    handlers.set(method, source.slice(openBraceIdx, i + 1));
  }
  return handlers;
}

function routePathToPattern(relRouteFile) {
  // e.g. "app/api/admin/experts/[id]/evidence/route.ts" -> /^\/api\/admin\/experts\/[^/]+\/evidence$/
  const withoutPrefix = relRouteFile.replace(/^app/, "").replace(/\/route\.ts$/, "");
  const escaped = withoutPrefix
    .split("/")
    .map((seg) => {
      if (/^\[.+\]$/.test(seg)) return "[^/]+";
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { routePath: withoutPrefix, regex: new RegExp(`^${escaped}$`) };
}

describe("OWASP #1 Broken Access Control & Static Security Audit", () => {
  const apiRouteFiles = walkFiles(
    path.join(REPO_ROOT, "app", "api"),
    (p) => p.endsWith(`${path.sep}route.ts`),
  ).sort();
  const callbackRoute = path.join(REPO_ROOT, "app", "auth", "callback", "route.ts");
  const allRouteFiles = [...apiRouteFiles, callbackRoute];

  it("all API routes and auth callback export runtime = 'nodejs' and dynamic = 'force-dynamic'", () => {
    assert.ok(apiRouteFiles.length >= 20, `expected >= 20 API routes, got ${apiRouteFiles.length}`);
    for (const file of allRouteFiles) {
      const rel = toPosixRel(file);
      const src = fs.readFileSync(file, "utf8");
      assert.match(src, /export\s+const\s+runtime\s*=\s*["']nodejs["']/, `${rel} missing runtime = "nodejs"`);
      assert.match(src, /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/, `${rel} missing dynamic = "force-dynamic"`);
    }
  });

  it("every admin-only route enforces requireAdmin() in every handler (incl. POST categories/niche-tags)", () => {
    const strictlyAdminAllMethods = [
      "app/api/admin/experts/route.ts",
      "app/api/admin/experts/[id]/evidence/route.ts",
      "app/api/admin/categories/[id]/route.ts",
      "app/api/admin/niche-tags/[id]/route.ts",
      "app/api/admin/settings/route.ts",
      "app/api/admin/audit-logs/route.ts",
    ];

    for (const rel of strictlyAdminAllMethods) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const handlers = extractExportedHandlers(src);
      assert.ok(handlers.size > 0, `${rel} must export at least one HTTP handler`);
      for (const [method, body] of handlers) {
        assert.match(
          body,
          /\bawait\s+requireAdmin\s*\(/,
          `${rel} ${method} must enforce await requireAdmin()`,
        );
      }
    }

    for (const rel of [
      "app/api/admin/categories/route.ts",
      "app/api/admin/niche-tags/route.ts",
    ]) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const handlers = extractExportedHandlers(src);
      assert.ok(handlers.has("GET") && handlers.has("POST"), `${rel} must export GET and POST`);
      assert.match(handlers.get("GET"), /\bawait\s+requireStaff\s*\(/, `${rel} GET must enforce requireStaff()`);
      assert.match(handlers.get("POST"), /\bawait\s+requireAdmin\s*\(/, `${rel} POST must enforce requireAdmin()`);
    }
  });

  it("every staff route enforces requireStaff() in every handler", () => {
    const staffRoutes = [
      "app/api/admin/overview/route.ts",
      "app/api/admin/reports/route.ts",
      "app/api/admin/topics/route.ts",
      "app/api/admin/posts/route.ts",
      "app/api/admin/comments/[id]/route.ts",
      "app/api/admin/users/route.ts",
    ];

    for (const rel of staffRoutes) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const handlers = extractExportedHandlers(src);
      assert.ok(handlers.size > 0, `${rel} must export at least one HTTP handler`);
      for (const [method, body] of handlers) {
        assert.match(
          body,
          /\bawait\s+requireStaff\s*\(/,
          `${rel} ${method} must enforce await requireStaff()`,
        );
      }
    }
  });

  it("admin/users explicitly blocks sub_admin from set_role, revoke_expert_domain, and targeting admin/sub_admin", () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, "app/api/admin/users/route.ts"), "utf8");
    const patchBody = extractExportedHandlers(src).get("PATCH") ?? "";
    assert.match(patchBody, /actor\.role\s*===\s*["']sub_admin["']/);
    assert.match(patchBody, /action\s*===\s*["']set_role["']\s*\|\|\s*action\s*===\s*["']revoke_expert_domain["']/);
    assert.match(patchBody, /target\.role\s*!==\s*["']user["']/);
    assert.match(patchBody, /return\s+jsonError\([\s\S]{0,200}403[\s\S]{0,40}FORBIDDEN/);
  });

  it("all mutating non-admin user routes enforce requireAuthUser() (fail-closed)", () => {
    const protectedMutating = [
      ["app/api/posts/route.ts", ["POST"]],
      ["app/api/posts/[id]/route.ts", ["PATCH", "DELETE"]],
      ["app/api/posts/[id]/comments/route.ts", ["POST"]],
      ["app/api/posts/[id]/expert-notes/route.ts", ["POST"]],
      ["app/api/posts/[id]/reviews/route.ts", ["POST", "DELETE"]],
      ["app/api/comments/[id]/route.ts", ["DELETE"]],
      ["app/api/topics/route.ts", ["POST"]],
      ["app/api/reports/route.ts", ["POST"]],
      ["app/api/profile/route.ts", ["PATCH", "DELETE"]],
      ["app/api/experts/applications/route.ts", ["GET", "POST"]],
      ["app/api/experts/applications/[id]/route.ts", ["DELETE"]],
      ["app/api/uploads/evidence/route.ts", ["POST"]],
      ["app/api/uploads/post-image/route.ts", ["POST"]],
    ];

    for (const [rel, methods] of protectedMutating) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const handlers = extractExportedHandlers(src);
      for (const method of methods) {
        const body = handlers.get(method);
        assert.ok(body, `${rel} missing ${method} handler`);
        assert.match(
          body,
          /\bawait\s+requireAuthUser\s*\(/,
          `${rel} ${method} must enforce await requireAuthUser()`,
        );
      }
    }
  });

  it("prevents email leaks in profiles queries and schema.sql CREATE TABLE profiles", () => {
    const schema = fs.readFileSync(path.join(REPO_ROOT, "supabase/schema.sql"), "utf8");
    const profilesTableMatch = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.profiles\s*\(([\s\S]*?)\);/i.exec(
      schema,
    );
    assert.ok(profilesTableMatch, "public.profiles CREATE TABLE not found in supabase/schema.sql");
    assert.equal(
      /\bemail\b/i.test(profilesTableMatch[1]),
      false,
      "public.profiles table must NOT define an email column",
    );

    const codeFiles = [
      ...walkFiles(path.join(REPO_ROOT, "app"), (p) => /\.(ts|tsx)$/.test(p)),
      ...walkFiles(path.join(REPO_ROOT, "lib"), (p) => /\.(ts|tsx)$/.test(p)),
    ];
    for (const file of codeFiles) {
      const rel = toPosixRel(file);
      const src = fs.readFileSync(file, "utf8");
      // Catch .from("profiles") ... .select("...email...")
      const profileSelectRe = /from\s*\(\s*["']profiles["']\s*\)[\s\S]{0,120}?\.select\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
      let match;
      while ((match = profileSelectRe.exec(src)) !== null) {
        assert.equal(
          /\bemail\b/i.test(match[1]),
          false,
          `${rel} selects email from profiles: ${match[1]}`,
        );
      }
      // Also guard PROFILE_COLUMNS / SAFE_PROFILE_FIELDS / PROFILE_FIELDS constants
      const constRe = /const\s+[A-Z_]*PROFILE[A-Z_]*\s*=\s*["'`]([^"'`]+)["'`]/g;
      while ((match = constRe.exec(src)) !== null) {
        assert.equal(
          /\bemail\b/i.test(match[1]),
          false,
          `${rel} profile field constant contains email: ${match[1]}`,
        );
      }
    }
  });

  it("enables RLS and revokes anon/authenticated access on every table in supabase/schema.sql, and keeps expert-evidence private", () => {
    const schema = fs.readFileSync(path.join(REPO_ROOT, "supabase/schema.sql"), "utf8");
    const tableRe = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.([a-z0-9_]+)/gi;
    const tables = [];
    let match;
    while ((match = tableRe.exec(schema)) !== null) {
      tables.push(match[1]);
    }
    assert.ok(tables.length >= 16, `expected >= 16 tables in schema.sql, got ${tables.length}`);

    for (const table of tables) {
      const rlsRe = new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`, "i");
      assert.match(schema, rlsRe, `Table public.${table} is missing ENABLE ROW LEVEL SECURITY`);
      const revokeRe = new RegExp(`REVOKE\\s+ALL\\s+ON\\s+TABLE[\\s\\S]*?public\\.${table}[\\s\\S]*?FROM\\s+anon,\\s*authenticated\\s*;`, "i");
      assert.match(schema, revokeRe, `Table public.${table} is missing REVOKE ALL ... FROM anon, authenticated`);
    }

    // expert-evidence bucket MUST have public = false
    const evidenceBucketRe =
      /INSERT\s+INTO\s+storage\.buckets\s*\([^)]*\)\s*VALUES\s*\(\s*'expert-evidence'\s*,\s*'expert-evidence'\s*,\s*(true|false)/i;
    const bucketMatch = evidenceBucketRe.exec(schema);
    assert.ok(bucketMatch, "expert-evidence storage bucket definition not found");
    assert.equal(bucketMatch[1].toLowerCase(), "false", "expert-evidence bucket MUST have public = false");
  });

  it("every /api/... caller in app/components/** and app/**/page.tsx maps to a real route file", () => {
    const routePatterns = apiRouteFiles.map((f) => routePathToPattern(toPosixRel(f)));
    const callers = [
      ...walkFiles(path.join(REPO_ROOT, "app", "components"), (p) => /\.(ts|tsx)$/.test(p)),
      ...walkFiles(path.join(REPO_ROOT, "app"), (p) => p.endsWith(`${path.sep}page.tsx`)),
    ];

    const seenCalls = [];
    const apiRefRe = /["'`](\/api\/[^"'`]+)["'`]/g;
    for (const file of callers) {
      const rel = toPosixRel(file);
      const src = fs.readFileSync(file, "utf8");
      let match;
      while ((match = apiRefRe.exec(src)) !== null) {
        const raw = match[1];
        // Normalize template expressions like ${encodeURIComponent(id)} -> placeholder segment, strip query string
        const withoutQuery = raw.split("?")[0];
        const normalized = withoutQuery
          .replace(/\$\{[^}]+\}/g, "__param__")
          .replace(/\/+$/, "");
        seenCalls.push({ rel, raw, normalized });
        const matched = routePatterns.some((rp) => rp.regex.test(normalized));
        assert.equal(
          matched,
          true,
          `API caller ${rel} references ${raw} (normalized: ${normalized}) with no matching route.ts`,
        );
      }
    }
    assert.ok(seenCalls.length >= 20, `expected >= 20 /api/ references, got ${seenCalls.length}`);
  });
});
