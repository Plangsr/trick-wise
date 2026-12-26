import { randomUUID } from "node:crypto";
import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import {
  ALLOWED_EVIDENCE_MIME_TYPES,
  APP_LIMITS,
  STORAGE_BUCKETS,
} from "@/lib/constants";
import {
  getClientIp,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  readBoundedUploadFile,
} from "@/lib/http";
import { validateUploadedBuffer } from "@/lib/image-validation";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const ip = getClientIp(req);
    const userLimit = checkRateLimit("upload-evidence-user", user.id, 15, 60_000 * 10);
    if (!userLimit.allowed) {
      return jsonRateLimited(userLimit.retryAfterSeconds);
    }
    const ipLimit = checkRateLimit("upload-evidence-ip", ip, 30, 60_000 * 10);
    if (!ipLimit.allowed) {
      return jsonRateLimited(ipLimit.retryAfterSeconds);
    }

    const { file, bytes } = await readBoundedUploadFile(
      req,
      "file",
      APP_LIMITS.MAX_EVIDENCE_FILE_BYTES,
    );

    const validation = validateUploadedBuffer(
      bytes,
      file.type,
      ALLOWED_EVIDENCE_MIME_TYPES,
      APP_LIMITS.MAX_EVIDENCE_FILE_BYTES,
    );

    if (!validation.ok) {
      const status = validation.code === "FILE_TOO_LARGE" ? 413 : 400;
      return jsonError(validation.error, status, validation.code);
    }

    const storagePath = `${user.id}/${randomUUID()}.${validation.ext}`;
    const admin = createAdminSupabaseClient();

    // Stored strictly in PRIVATE expert-evidence bucket (no public URL returned)
    const { error: uploadError } = await admin.storage
      .from(STORAGE_BUCKETS.EXPERT_EVIDENCE)
      .upload(storagePath, bytes, {
        contentType: validation.mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("[api/uploads/evidence] upload error:", uploadError.message);
      return jsonError("ไม่สามารถอัปโหลดเอกสารหลักฐานได้ในขณะนี้", 500, "UPLOAD_FAILED");
    }

    return jsonOk(
      {
        path: storagePath,
        storage_path: storagePath,
        mime: validation.mime,
        size: validation.size,
      },
      201,
    );
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/uploads/evidence] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการอัปโหลดเอกสารหลักฐาน", 500, "INTERNAL_ERROR");
  }
}
