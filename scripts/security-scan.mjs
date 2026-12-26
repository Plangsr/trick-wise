import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "out",
  "coverage",
]);

const EXCLUDED_REL_PREFIXES = ["public/images/"];

const EXCLUDED_FILENAMES = new Set(["package-lock.json"]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".svg",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".pdf",
  ".zip",
  ".gz",
  ".tar",
  ".mp4",
  ".webm",
  ".mp3",
  ".wav",
  ".tsbuildinfo",
]);

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx"]);

// Only scan tracked/template env files for hardcoded secret values.
// Local gitignored `.env` / `.env.local` files are enforced as untracked by
// checkGitTrackedSensitiveFiles() below.
const SCANNABLE_EXTRA_NAMES = new Set([".env.example", ".gitignore"]);

const SECRET_RULES = [
  {
    id: "SECRET_JWT",
    description: "Hardcoded JWT token literal detected",
    regex: new RegExp(["\\beyJ", "[A-Za-z0-9_-]{10,}\\.eyJ", "[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}"].join("")),
  },
  {
    id: "SECRET_SK_KEY",
    description: "Hardcoded API secret key (sk-...) detected",
    regex: new RegExp(["\\bsk-(?:proj-|ant-)?", "[A-Za-z0-9_-]{20,}\\b"].join("")),
  },
  {
    id: "SECRET_GOOGLE_API_KEY",
    description: "Hardcoded Google API key (AIza...) detected",
    regex: new RegExp(["\\bAI", "za[0-9A-Za-z_-]{30,}\\b"].join("")),
  },
  {
    id: "SECRET_GITHUB_PAT_CLASSIC",
    description: "Hardcoded GitHub token (ghp_...) detected",
    regex: new RegExp(["\\bgh", "p_[A-Za-z0-9]{20,}\\b"].join("")),
  },
  {
    id: "SECRET_GITHUB_PAT_FINE",
    description: "Hardcoded GitHub fine-grained token (github_pat_...) detected",
    regex: new RegExp(["\\bgithub_", "pat_[A-Za-z0-9_]{20,}\\b"].join("")),
  },
  {
    id: "SECRET_SLACK_TOKEN",
    description: "Hardcoded Slack token (xox...) detected",
    regex: new RegExp(["\\bxox", "[baprs]-[A-Za-z0-9-]{10,}\\b"].join("")),
  },
  {
    id: "SECRET_DISCORD_WEBHOOK",
    description: "Hardcoded Discord webhook URL with ID and token detected",
    regex: new RegExp(
      ["https?://(?:(?:ptb|canary)\\.)?discord", "(?:app)?\\.com/api/webhooks/\\d{10,}/[A-Za-z0-9_-]{20,}"].join(""),
      "i",
    ),
  },
  {
    id: "SECRET_PRIVATE_KEY",
    description: "Hardcoded private key block detected",
    regex: new RegExp(["-----BEGIN ", "(?:[A-Z0-9 ]+ )?PRIVATE ", "KEY-----"].join("")),
  },
  {
    id: "SECRET_HARDCODED_ADMIN_EMAILS",
    description: "Hardcoded ADMIN_EMAILS email literal or fallback detected",
    regex: new RegExp(
      [
        "(?:",
        "\\bADMIN_EMAILS\\s*[:=]\\s*[\"'][^\"']*@[^\"']*[\"']",
        "|",
        "process\\.env\\.ADMIN_EMAILS\\s*(?:\\|\\||\\?\\?)\\s*[\"'][^\"']+[\"']",
        ")",
      ].join(""),
    ),
  },
  {
    id: "SECRET_HARDCODED_SERVICE_ROLE_KEY",
    description: "Hardcoded SUPABASE_SERVICE_ROLE_KEY literal or fallback detected",
    regex: new RegExp(
      [
        "(?:",
        "\\bSUPABASE_SERVICE_ROLE_KEY\\s*[:=]\\s*[\"'](?!your-supabase)[A-Za-z0-9._-]{16,}[\"']",
        "|",
        "process\\.env\\.SUPABASE_SERVICE_ROLE_KEY\\s*(?:\\|\\||\\?\\?)\\s*[\"'][^\"']+[\"']",
        ")",
      ].join(""),
    ),
  },
];

const UNSAFE_CODE_RULES = [
  {
    id: "UNSAFE_DANGEROUS_HTML",
    description: "Unsafe React raw HTML injection sink detected",
    regex: new RegExp(["\\bdangerously", "SetInnerHTML\\b"].join("")),
    appliesTo: () => true,
  },
  {
    id: "UNSAFE_INNER_HTML",
    description: "Unsafe DOM inner HTML assignment/access detected",
    regex: new RegExp(["\\binner", "HTML\\b"].join("")),
    appliesTo: () => true,
  },
  {
    id: "UNSAFE_OUTER_HTML",
    description: "Unsafe DOM outer HTML assignment/access detected",
    regex: new RegExp(["\\bouter", "HTML\\b"].join("")),
    appliesTo: () => true,
  },
  {
    id: "UNSAFE_EVAL",
    description: "Unsafe dynamic code evaluation call detected",
    regex: new RegExp(["(?<![.\\w$])ev", "al\\s*\\("].join("")),
    appliesTo: () => true,
  },
  {
    id: "UNSAFE_NEW_FUNCTION",
    description: "Unsafe Function constructor call detected",
    regex: new RegExp(["\\bnew\\s+", "Function\\b"].join("")),
    appliesTo: () => true,
  },
  {
    id: "UNSAFE_APP_SUPABASE_FROM",
    description: "Direct supabase.from(...) usage inside app/ is disallowed (use Server API Proxy)",
    regex: new RegExp(["\\bsupabase\\.", "from\\s*\\("].join("")),
    appliesTo: (relPath) => relPath.startsWith("app/"),
  },
  {
    id: "UNSAFE_SVG_UPLOAD_ALLOW",
    description: "SVG MIME type must not be allowed in upload validation",
    regex: new RegExp(["image/", "svg\\+xml"].join(""), "i"),
    appliesTo: (relPath) =>
      relPath === "lib/image-validation.ts" || relPath.startsWith("app/api/uploads/"),
  },
];

function toPosixRelative(absPath) {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/");
}

function shouldSkipDir(absDirPath) {
  const name = path.basename(absDirPath);
  if (EXCLUDED_DIRS.has(name)) return true;
  const rel = toPosixRelative(absDirPath) + "/";
  return EXCLUDED_REL_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

function isBinaryBuffer(buf) {
  const inspectLen = Math.min(buf.length, 4096);
  for (let i = 0; i < inspectLen; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function collectFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!shouldSkipDir(absPath)) {
        collectFiles(absPath, out);
      }
      continue;
    }
    if (!entry.isFile()) continue;
    if (EXCLUDED_FILENAMES.has(entry.name)) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) continue;

    const rel = toPosixRelative(absPath);
    if (EXCLUDED_REL_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;

    // Skip local secret env files during content scan; git tracked check rejects
    // any `.env*` file (other than `.env.example`) if ever staged/tracked.
    if (entry.name === ".env" || (entry.name.startsWith(".env.") && entry.name !== ".env.example")) {
      continue;
    }

    if (ext === "" && !SCANNABLE_EXTRA_NAMES.has(entry.name)) {
      continue;
    }

    out.push(absPath);
  }
  return out;
}

/**
 * Replaces JS/TS single-line and block comments with spaces while keeping
 * string literals and newline positions intact for accurate line reporting.
 */
function stripJsCommentsPreserveLines(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  let state = "code"; // code | single | double | template | lineComment | blockComment

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "lineComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "blockComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "'") state = "single";
      else if (ch === '"') state = "double";
      else if (ch === "`") state = "template";
      out += ch;
      i += 1;
      continue;
    }

    if (state === "lineComment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
      continue;
    }

    if (state === "blockComment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += ch === "\n" ? "\n" : " ";
      i += 1;
      continue;
    }

    // String / template states
    if (ch === "\\" && i + 1 < len) {
      out += ch + next;
      i += 2;
      continue;
    }
    if (
      (state === "single" && ch === "'") ||
      (state === "double" && ch === '"') ||
      (state === "template" && ch === "`")
    ) {
      state = "code";
    }
    out += ch;
    i += 1;
  }

  return out;
}

function isSensitiveTrackedPath(relPath) {
  const posix = relPath.split("\\").join("/");
  const base = path.posix.basename(posix);
  const lowerBase = base.toLowerCase();

  if (lowerBase === ".env.example") return null;
  if (lowerBase === ".env" || lowerBase.startsWith(".env.")) {
    return "TRACKED_ENV_FILE";
  }
  if (lowerBase.endsWith(".pem")) return "TRACKED_PEM_FILE";
  if (lowerBase.endsWith(".key")) return "TRACKED_KEY_FILE";
  if (/^credentials.*\.json$/i.test(base)) return "TRACKED_CREDENTIALS_FILE";
  if (/^service-account.*\.json$/i.test(base)) return "TRACKED_SERVICE_ACCOUNT_FILE";
  return null;
}

function checkTrackedSensitiveFiles() {
  const findings = [];
  let inGitRepo = false;
  try {
    const check = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    });
    inGitRepo = check.trim() === "true";
  } catch {
    return { inGitRepo: false, trackedCount: 0, findings };
  }

  if (!inGitRepo) {
    return { inGitRepo: false, trackedCount: 0, findings };
  }

  const raw = execFileSync("git", ["ls-files", "-z"], {
    cwd: REPO_ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const files = raw
    .toString("utf8")
    .split("\0")
    .filter((entry) => entry.length > 0);

  for (const rel of files) {
    const ruleId = isSensitiveTrackedPath(rel);
    if (ruleId) {
      findings.push({
        ruleId,
        file: rel.split("\\").join("/"),
        line: 0,
        message: "Sensitive file must not be tracked in Git",
      });
    }
  }

  return { inGitRepo: true, trackedCount: files.length, findings };
}

function scanRepository() {
  const files = collectFiles(REPO_ROOT).sort();
  const findings = [];
  let scannedCount = 0;

  for (const absPath of files) {
    const buf = fs.readFileSync(absPath);
    if (isBinaryBuffer(buf)) continue;
    scannedCount += 1;

    const relPath = toPosixRelative(absPath);
    const content = buf.toString("utf8");
    const rawLines = content.split(/\r?\n/);

    // 1. Secret scanning across raw lines (including comments and env templates)
    for (let i = 0; i < rawLines.length; i += 1) {
      const line = rawLines[i] ?? "";
      if (relPath === ".env.example") {
        // Ignore empty assignments or known placeholder template lines
        if (/^\s*#/.test(line) || /^\s*[A-Z0-9_]+\s*=\s*$/.test(line)) continue;
        if (/your-project-ref|your-supabase-anon-key|your-supabase-service-role-key/i.test(line)) {
          continue;
        }
      }
      for (const rule of SECRET_RULES) {
        if (rule.regex.test(line)) {
          findings.push({
            ruleId: rule.id,
            file: relPath,
            line: i + 1,
            message: rule.description,
          });
        }
      }
    }

    // 2. Unsafe code pattern scanning (comment-stripped for JS/TS)
    const ext = path.extname(absPath).toLowerCase();
    if (CODE_EXTENSIONS.has(ext)) {
      const codeLines = stripJsCommentsPreserveLines(content).split(/\r?\n/);
      for (const rule of UNSAFE_CODE_RULES) {
        if (!rule.appliesTo(relPath)) continue;
        for (let i = 0; i < codeLines.length; i += 1) {
          const line = codeLines[i] ?? "";
          if (rule.regex.test(line)) {
            findings.push({
              ruleId: rule.id,
              file: relPath,
              line: i + 1,
              message: rule.description,
            });
          }
        }
      }
    }
  }

  const gitResult = checkTrackedSensitiveFiles();
  findings.push(...gitResult.findings);

  return { scannedCount, gitResult, findings };
}

function main() {
  const { scannedCount, gitResult, findings } = scanRepository();

  console.log("=== TrickWise Security Scan ===");
  console.log(`Root: ${REPO_ROOT}`);
  console.log(`Source files scanned: ${scannedCount}`);
  if (gitResult.inGitRepo) {
    console.log(`Git tracked files checked: ${gitResult.trackedCount}`);
  } else {
    console.log("Git tracked files check: skipped (not inside a git repository)");
  }

  if (findings.length === 0) {
    console.log("Findings: 0");
    console.log("PASS: No hardcoded secrets, unsafe code patterns, or sensitive tracked files detected.");
    return 0;
  }

  console.error(`Findings: ${findings.length}`);
  for (const finding of findings) {
    const loc = finding.line > 0 ? `${finding.file}:${finding.line}` : finding.file;
    console.error(`- [${finding.ruleId}] ${loc} — ${finding.message}`);
  }
  return 1;
}

process.exitCode = main();
