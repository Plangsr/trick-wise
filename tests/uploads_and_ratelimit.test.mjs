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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trickwise-upload-test-"));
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

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, // WEBP
  0x56, 0x50, 0x38, 0x20,
]);
const PDF_BYTES = Buffer.from("%PDF-1.7\n%test\n", "ascii");
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "utf8");
const HTML_BYTES = Buffer.from("<!doctype html><html><body>hi</body></html>", "utf8");

let loader;
let imageValidation;
let rateLimit;
let constants;

before(() => {
  loader = compileAndLoadTs(["lib/constants.ts", "lib/image-validation.ts", "lib/rate-limit.ts"]);
  constants = loader.load("lib/constants.ts");
  imageValidation = loader.load("lib/image-validation.ts");
  rateLimit = loader.load("lib/rate-limit.ts");
});

after(() => {
  loader?.cleanup();
});

describe("lib/image-validation.ts", () => {
  it("accepts valid PNG, JPEG, WebP, and PDF buffers matching declared MIME", () => {
    const pngRes = imageValidation.validateUploadedBuffer(
      PNG_BYTES,
      "image/png",
      constants.ALLOWED_IMAGE_MIME_TYPES,
      1024,
    );
    assert.deepEqual(pngRes, { ok: true, mime: "image/png", ext: "png", size: PNG_BYTES.byteLength });

    const jpgRes = imageValidation.validateUploadedBuffer(
      JPEG_BYTES,
      "image/jpeg; charset=binary",
      constants.ALLOWED_IMAGE_MIME_TYPES,
      1024,
    );
    assert.deepEqual(jpgRes, { ok: true, mime: "image/jpeg", ext: "jpg", size: JPEG_BYTES.byteLength });

    const webpRes = imageValidation.validateUploadedBuffer(
      WEBP_BYTES,
      "image/webp",
      constants.ALLOWED_IMAGE_MIME_TYPES,
      1024,
    );
    assert.deepEqual(webpRes, { ok: true, mime: "image/webp", ext: "webp", size: WEBP_BYTES.byteLength });

    const pdfRes = imageValidation.validateUploadedBuffer(
      PDF_BYTES,
      "application/pdf",
      constants.ALLOWED_EVIDENCE_MIME_TYPES,
      1024,
    );
    assert.deepEqual(pdfRes, { ok: true, mime: "application/pdf", ext: "pdf", size: PDF_BYTES.byteLength });
  });

  it("rejects SVG, HTML, spoofed MIME, PDF in image-only bucket, empty, and oversized files", () => {
    const svgMime = ["image/", "svg+xml"].join("");
    assert.equal(
      imageValidation.validateUploadedBuffer(SVG_BYTES, svgMime, constants.ALLOWED_EVIDENCE_MIME_TYPES, 1024).code,
      "INVALID_MIME",
    );
    assert.equal(
      imageValidation.validateUploadedBuffer(SVG_BYTES, "image/png", constants.ALLOWED_IMAGE_MIME_TYPES, 1024).code,
      "UNSUPPORTED_FILE_SIGNATURE",
    );
    assert.equal(
      imageValidation.validateUploadedBuffer(HTML_BYTES, "text/html", constants.ALLOWED_EVIDENCE_MIME_TYPES, 1024).code,
      "INVALID_MIME",
    );
    assert.equal(
      imageValidation.validateUploadedBuffer(HTML_BYTES, "image/jpeg", constants.ALLOWED_IMAGE_MIME_TYPES, 1024).code,
      "UNSUPPORTED_FILE_SIGNATURE",
    );
    // Spoofed MIME: PNG magic bytes claiming JPEG
    assert.equal(
      imageValidation.validateUploadedBuffer(PNG_BYTES, "image/jpeg", constants.ALLOWED_IMAGE_MIME_TYPES, 1024).code,
      "MAGIC_BYTE_MISMATCH",
    );
    // PDF disallowed in post image allowlist
    assert.equal(
      imageValidation.validateUploadedBuffer(PDF_BYTES, "application/pdf", constants.ALLOWED_IMAGE_MIME_TYPES, 1024).code,
      "INVALID_MIME",
    );
    // Empty file
    assert.equal(
      imageValidation.validateUploadedBuffer(new Uint8Array(0), "image/png", constants.ALLOWED_IMAGE_MIME_TYPES, 1024).code,
      "EMPTY_FILE",
    );
    // Oversize file
    assert.equal(
      imageValidation.validateUploadedBuffer(PNG_BYTES, "image/png", constants.ALLOWED_IMAGE_MIME_TYPES, 4).code,
      "FILE_TOO_LARGE",
    );
  });

  it("enforces owner prefix and rejects path traversal in isOwnedStoragePath", () => {
    const uid = "user-123";
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/photo_1.png`, uid, ["png", "jpg"]), true);
    assert.equal(imageValidation.isOwnedStoragePath(`other/${uid}/photo.png`, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/../other/photo.png`, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/sub/photo.png`, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}\\photo.png`, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/photo.png?token=1`, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/photo.svg`, uid, ["png", "jpg", "webp"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/photo.png `, uid, ["png"]), false);
    assert.equal(imageValidation.isOwnedStoragePath(`${uid}/photo.png\0.jpg`, uid, ["jpg"]), false);
  });
});

describe("lib/rate-limit.ts", () => {
  it("enforces maxRequests and returns retryAfterSeconds when limited", () => {
    const bucket = `test-limit-${Date.now()}`;
    const r1 = rateLimit.checkRateLimit(bucket, "ip-1", 2, 10_000);
    const r2 = rateLimit.checkRateLimit(bucket, "ip-1", 2, 10_000);
    const r3 = rateLimit.checkRateLimit(bucket, "ip-1", 2, 10_000);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.equal(r3.remaining, 0);
    assert.ok(r3.retryAfterSeconds >= 1 && r3.retryAfterSeconds <= 10);

    // Different key is unaffected
    const other = rateLimit.checkRateLimit(bucket, "ip-2", 2, 10_000);
    assert.equal(other.allowed, true);
  });

  it("caps memory strictly at MAX_KEYS_PER_BUCKET (2000) under >2000 keys", () => {
    const bucket = `test-evict-${Date.now()}`;
    const cap = rateLimit.MAX_KEYS_PER_BUCKET;
    assert.equal(cap, 2000);

    for (let i = 0; i < cap + 500; i += 1) {
      const res = rateLimit.checkRateLimit(bucket, `key-${i}`, 5, 60_000);
      assert.equal(res.allowed, true);
    }

    const bucketMap = globalThis.__trickwiseRateLimitStore.get(bucket);
    assert.ok(bucketMap, "bucket map should exist");
    assert.ok(bucketMap.size <= cap, `expected <= ${cap} keys, got ${bucketMap.size}`);
    assert.equal(bucketMap.has("key-0"), false, "oldest key should have been evicted");
    assert.equal(bucketMap.has(`key-${cap + 499}`), true, "newest key should remain");
  });
});
