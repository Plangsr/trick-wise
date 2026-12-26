export type AllowedUploadMime =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "application/pdf";

export type SafeUploadExtension = "png" | "jpg" | "webp" | "pdf";

export type UploadValidationErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "INVALID_MIME"
  | "UNSUPPORTED_FILE_SIGNATURE"
  | "MAGIC_BYTE_MISMATCH";

export type UploadValidationResult =
  | {
      ok: true;
      mime: AllowedUploadMime;
      ext: SafeUploadExtension;
      size: number;
    }
  | {
      ok: false;
      code: UploadValidationErrorCode;
      error: string;
    };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const; // "RIFF"
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const; // "WEBP"
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // "%PDF-"

const MIME_TO_EXT: Record<AllowedUploadMime, SafeUploadExtension> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const SAFE_OBJECT_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/;

function startsWithBytes(
  buffer: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean {
  if (buffer.byteLength < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[offset + i] !== signature[i]) return false;
  }
  return true;
}

function normalizeDeclaredMime(rawMime: string): string {
  const base = rawMime.split(";")[0] ?? "";
  return base.trim().toLowerCase();
}

export function getSafeExtensionForMime(mime: AllowedUploadMime): SafeUploadExtension {
  return MIME_TO_EXT[mime];
}

/**
 * Inspects binary magic bytes to determine the true uploaded file format.
 * Only PNG, JPEG, WebP, and PDF signatures are recognized.
 * SVG, XML, HTML, scripts, and polyglot headers return null.
 */
export function detectMimeFromMagicBytes(buffer: Uint8Array): AllowedUploadMime | null {
  if (startsWithBytes(buffer, PNG_SIGNATURE, 0)) {
    return "image/png";
  }
  if (startsWithBytes(buffer, JPEG_SIGNATURE, 0)) {
    return "image/jpeg";
  }
  if (
    buffer.byteLength >= 12 &&
    startsWithBytes(buffer, RIFF_SIGNATURE, 0) &&
    startsWithBytes(buffer, WEBP_SIGNATURE, 8)
  ) {
    return "image/webp";
  }
  if (startsWithBytes(buffer, PDF_SIGNATURE, 0)) {
    return "application/pdf";
  }
  return null;
}

/**
 * Strictly validates an uploaded file buffer against size bounds, declared MIME
 * allowlist, and real binary magic bytes. Rejects SVG, HTML, spoofed MIME types,
 * empty payloads, and oversized files.
 */
export function validateUploadedBuffer(
  buffer: Uint8Array,
  declaredMime: string,
  allowedMimes: readonly AllowedUploadMime[],
  maxBytes: number,
): UploadValidationResult {
  if (buffer.byteLength === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      error: "ไฟล์ที่อัปโหลดไม่มีข้อมูล",
    };
  }

  if (buffer.byteLength > maxBytes) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      error: "ขนาดไฟล์เกินกว่าขีดจำกัดที่อนุญาต",
    };
  }

  const normalizedMime = normalizeDeclaredMime(declaredMime);
  const allowedSet = new Set<string>(allowedMimes);
  if (!normalizedMime || !allowedSet.has(normalizedMime)) {
    return {
      ok: false,
      code: "INVALID_MIME",
      error: "ชนิดไฟล์ไม่ได้รับอนุญาต (รองรับเฉพาะไฟล์ที่กำหนด ห้าม SVG/HTML)",
    };
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  if (!detectedMime || !allowedSet.has(detectedMime)) {
    return {
      ok: false,
      code: "UNSUPPORTED_FILE_SIGNATURE",
      error: "เนื้อหาไฟล์ไม่ตรงกับรูปแบบไฟล์ที่ปลอดภัยที่รองรับ",
    };
  }

  if (detectedMime !== normalizedMime) {
    return {
      ok: false,
      code: "MAGIC_BYTE_MISMATCH",
      error: "ชนิดไฟล์ที่แจ้งไม่ตรงกับโครงสร้างไฟล์จริง",
    };
  }

  return {
    ok: true,
    mime: detectedMime,
    ext: getSafeExtensionForMime(detectedMime),
    size: buffer.byteLength,
  };
}

/**
 * Ensures a storage object path strictly belongs to `userId/`, contains no
 * traversal segments or unsafe characters, and optionally matches an extension allowlist.
 */
export function isOwnedStoragePath(
  storagePath: string,
  userId: string,
  allowedExts?: readonly string[],
): boolean {
  if (!storagePath || !userId) return false;
  if (storagePath !== storagePath.trim()) return false;
  if (
    storagePath.includes("..") ||
    storagePath.includes("\\") ||
    storagePath.includes("?") ||
    storagePath.includes("#") ||
    storagePath.includes(":") ||
    /[\u0000-\u001f\u007f]/.test(storagePath)
  ) {
    return false;
  }

  const prefix = `${userId}/`;
  if (!storagePath.startsWith(prefix)) return false;

  const objectName = storagePath.slice(prefix.length);
  if (!SAFE_OBJECT_NAME_REGEX.test(objectName)) return false;

  if (allowedExts && allowedExts.length > 0) {
    const dotIndex = objectName.lastIndexOf(".");
    if (dotIndex <= 0 || dotIndex === objectName.length - 1) return false;
    const ext = objectName.slice(dotIndex + 1).toLowerCase();
    return allowedExts.includes(ext);
  }

  return true;
}
