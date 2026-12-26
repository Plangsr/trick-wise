import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export const NO_STORE_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class JsonBodyError extends Error {
  public readonly status: 400 | 413;
  public readonly code: string;

  constructor(status: 400 | 413, code: string, message: string) {
    super(message);
    this.name = "JsonBodyError";
    this.status = status;
    this.code = code;
  }
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, data },
    { status, headers: NO_STORE_HEADERS },
  );
}

export function jsonError(
  message: string,
  status: number,
  code?: string,
  extraHeaders?: Record<string, string>,
): NextResponse {
  const payload = code
    ? { ok: false, error: message, code }
    : { ok: false, error: message };
  return NextResponse.json(payload, {
    status,
    headers: {
      ...NO_STORE_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

export function jsonRateLimited(retryAfterSeconds: number): NextResponse {
  const safeRetry = Math.max(1, Math.ceil(retryAfterSeconds));
  return jsonError(
    `ส่งคำขอบ่อยเกินกำหนด กรุณารอสักครู่แล้วลองใหม่ (${safeRetry} วินาที)`,
    429,
    "RATE_LIMITED",
    { "Retry-After": String(safeRetry) },
  );
}

export function formatZodError(error: ZodError): string {
  const first = error.issues[0];
  if (!first) return "ข้อมูลที่ส่งมาไม่ถูกต้อง";
  return first.message || "ข้อมูลที่ส่งมาไม่ถูกต้อง";
}

export function parseUuidParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!UUID_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp && cfIp.length <= 64) return cfIp;
  return "unknown";
}

/**
 * Reads and parses a JSON request body while strictly bounding byte size
 * (checks Content-Length early AND enforces exact streamed byte ceiling).
 */
export async function readBoundedJson(
  req: Request,
  maxBytes = 65_536,
): Promise<unknown> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (!Number.isFinite(declaredLength) || declaredLength < 0) {
      throw new JsonBodyError(400, "INVALID_CONTENT_LENGTH", "Header Content-Length ไม่ถูกต้อง");
    }
    if (declaredLength > maxBytes) {
      throw new JsonBodyError(413, "PAYLOAD_TOO_LARGE", "ข้อมูลที่ส่งมามีขนาดใหญ่เกินกำหนด");
    }
  }

  if (!req.body) {
    throw new JsonBodyError(400, "INVALID_JSON", "ไม่พบข้อมูล JSON ในคำขอ");
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new JsonBodyError(413, "PAYLOAD_TOO_LARGE", "ข้อมูลที่ส่งมามีขนาดใหญ่เกินกำหนด");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new JsonBodyError(400, "INVALID_JSON", "ไม่พบข้อมูล JSON ในคำขอ");
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(merged);
  } catch {
    throw new JsonBodyError(400, "INVALID_ENCODING", "ข้อมูลข้อความต้องเข้ารหัสแบบ UTF-8");
  }

  try {
    return JSON.parse(decoded) as unknown;
  } catch {
    throw new JsonBodyError(400, "INVALID_JSON", "รูปแบบข้อมูล JSON ไม่ถูกต้อง");
  }
}

/**
 * Reads a single uploaded file from multipart/form-data with early Content-Length
 * and exact byte-size bounds.
 */
export async function readBoundedUploadFile(
  req: Request,
  fieldName: string,
  maxFileBytes: number,
  multipartOverheadBytes = 256 * 1024,
): Promise<{ file: File; bytes: Uint8Array }> {
  const maxBodyBytes = maxFileBytes + multipartOverheadBytes;
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (!Number.isFinite(declaredLength) || declaredLength < 0) {
      throw new JsonBodyError(400, "INVALID_CONTENT_LENGTH", "Header Content-Length ไม่ถูกต้อง");
    }
    if (declaredLength > maxBodyBytes) {
      throw new JsonBodyError(413, "FILE_TOO_LARGE", "ไฟล์ที่อัปโหลดมีขนาดใหญ่เกินกำหนด");
    }
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    throw new JsonBodyError(400, "INVALID_FORM_DATA", "รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง");
  }

  const entry = formData.get(fieldName);
  if (!(entry instanceof File)) {
    throw new JsonBodyError(400, "MISSING_FILE", "กรุณาเลือกไฟล์ที่ต้องการอัปโหลด");
  }

  if (entry.size === 0) {
    throw new JsonBodyError(400, "EMPTY_FILE", "ไฟล์ที่เลือกไม่มีข้อมูล");
  }
  if (entry.size > maxFileBytes) {
    throw new JsonBodyError(413, "FILE_TOO_LARGE", "ไฟล์ที่อัปโหลดมีขนาดใหญ่เกินกำหนด");
  }

  const arrayBuffer = await entry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.byteLength === 0) {
    throw new JsonBodyError(400, "EMPTY_FILE", "ไฟล์ที่เลือกไม่มีข้อมูล");
  }
  if (bytes.byteLength > maxFileBytes) {
    throw new JsonBodyError(413, "FILE_TOO_LARGE", "ไฟล์ที่อัปโหลดมีขนาดใหญ่เกินกำหนด");
  }

  return { file: entry, bytes };
}

export function isPgUniqueViolation(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "23505";
}

export function isPgForeignKeyViolation(
  error: { code?: string | null } | null | undefined,
): boolean {
  return error?.code === "23503";
}
