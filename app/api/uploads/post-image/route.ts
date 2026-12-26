import { randomUUID } from "node:crypto";
import { authErrorToResponse, requireAuthUser } from "@/lib/auth";
import {
  ALLOWED_IMAGE_MIME_TYPES,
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
import { resolvePostImageUrl } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuthUser();

    const ip = getClientIp(req);
    const userLimit = checkRateLimit("upload-post-image-user", user.id, 20, 60_000 * 10);
    if (!userLimit.allowed) {
      return jsonRateLimited(userLimit.retryAfterSeconds);
    }
    const ipLimit = checkRateLimit("upload-post-image-ip", ip, 40, 60_000 * 10);
    if (!ipLimit.allowed) {
      return jsonRateLimited(ipLimit.retryAfterSeconds);
    }

    const { file, bytes } = await readBoundedUploadFile(
      req,
      "file",
      APP_LIMITS.MAX_POST_IMAGE_BYTES,
    );

    const validation = validateUploadedBuffer(
      bytes,
      file.type,
      ALLOWED_IMAGE_MIME_TYPES,
      APP_LIMITS.MAX_POST_IMAGE_BYTES,
    );

    if (!validation.ok) {
      const status = validation.code === "FILE_TOO_LARGE" ? 413 : 400;
      return jsonError(validation.error, status, validation.code);
    }

    const storagePath = `${user.id}/${randomUUID()}.${validation.ext}`;
    const admin = createAdminSupabaseClient();

    const { error: uploadError } = await admin.storage
      .from(STORAGE_BUCKETS.POST_IMAGES)
      .upload(storagePath, bytes, {
        contentType: validation.mime,
        upsert: false,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("[api/uploads/post-image] upload error:", uploadError.message);
      return jsonError("ไม่สามารถอัปโหลดรูปภาพได้ในขณะนี้", 500, "UPLOAD_FAILED");
    }

    const url = resolvePostImageUrl(storagePath);

    return jsonOk(
      {
        path: storagePath,
        storage_path: storagePath,
        url,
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
    console.error("[api/uploads/post-image] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ", 500, "INTERNAL_ERROR");
  }
}
