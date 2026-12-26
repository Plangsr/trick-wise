import {
  authErrorToResponse,
  getAuthenticatedUser,
  isUserSuspendedOrBanned,
  requireAuthUser,
  writeAuditLog,
} from "@/lib/auth";
import { STORAGE_BUCKETS } from "@/lib/constants";
import {
  formatZodError,
  JsonBodyError,
  jsonError,
  jsonOk,
  jsonRateLimited,
  parseUuidParam,
  readBoundedJson,
} from "@/lib/http";
import { isOwnedStoragePath } from "@/lib/image-validation";
import { checkRateLimit } from "@/lib/rate-limit";
import { getPostDetail } from "@/lib/server-data";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { sanitizeHttpUrl } from "@/lib/url-safety";
import { updatePostSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const viewer = await getAuthenticatedUser().catch(() => null);
    const detail = await getPostDetail(postId, viewer);
    if (!detail) {
      return jsonError("ไม่พบโพสต์ทริกที่ต้องการ", 404, "NOT_FOUND");
    }

    return jsonOk(detail);
  } catch (error) {
    console.error("[api/posts/[id] GET] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถโหลดรายละเอียดโพสต์ได้", 500, "INTERNAL_ERROR");
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireAuthUser();

    const rl = checkRateLimit("post-update", user.id, 20, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: existingPost } = await admin
      .from("posts")
      .select("id, author_id, status")
      .eq("id", postId)
      .maybeSingle();

    if (!existingPost) {
      return jsonError("ไม่พบโพสต์ทริกที่ต้องการแก้ไข", 404, "NOT_FOUND");
    }

    // Owner edits content only
    if (existingPost.author_id !== user.id) {
      return jsonError("คุณไม่มีสิทธิ์แก้ไขโพสต์ของผู้ใช้อื่น", 403, "FORBIDDEN");
    }

    if (existingPost.status === "removed") {
      return jsonError(
        "โพสต์นี้ถูกลบโดยผู้ดูแลระบบแล้ว จึงไม่สามารถแก้ไขได้",
        403,
        "POST_REMOVED",
      );
    }

    const body = await readBoundedJson(req, 65_536);
    const parsed = updatePostSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(formatZodError(parsed.error), 400, "VALIDATION_ERROR");
    }

    const payload = parsed.data;

    if (payload.images) {
      for (const img of payload.images) {
        if (!isOwnedStoragePath(img.storage_path, user.id, ["png", "jpg", "webp"])) {
          return jsonError(
            "ที่อยู่รูปภาพไม่ถูกต้องหรือไม่ได้อัปโหลดโดยบัญชีของคุณ",
            403,
            "INVALID_IMAGE_PATH",
          );
        }
      }
    }

    const updates: Record<string, unknown> = {};
    if (payload.title !== undefined) updates.title = payload.title;
    if (payload.summary !== undefined) updates.summary = payload.summary;
    if (payload.steps_markdown !== undefined) updates.steps_markdown = payload.steps_markdown;
    if (payload.best_for !== undefined) updates.best_for = payload.best_for;
    if (payload.limitations !== undefined) updates.limitations = payload.limitations;

    if (payload.topic_id !== undefined) {
      const { data: topic } = await admin
        .from("topics")
        .select("id, category_id, status")
        .eq("id", payload.topic_id)
        .maybeSingle();

      if (!topic || topic.status !== "approved") {
        return jsonError("หัวข้อที่เลือกไม่พบหรือยังไม่ได้รับการอนุมัติ", 400, "INVALID_TOPIC");
      }
      updates.topic_id = topic.id;
      updates.category_id = topic.category_id;
    }

    if (payload.niche_tag_ids !== undefined) {
      const uniqueTagIds = Array.from(new Set(payload.niche_tag_ids));
      if (uniqueTagIds.length > 0) {
        const { data: validTags } = await admin
          .from("niche_tags")
          .select("id")
          .in("id", uniqueTagIds)
          .eq("is_active", true);
        if (!validTags || validTags.length !== uniqueTagIds.length) {
          return jsonError("แท็กกลุ่มเฉพาะบางรายการไม่ถูกต้องหรือถูกปิดใช้งาน", 400, "INVALID_TAGS");
        }
      }
    }

    let updatedPost = existingPost;
    if (Object.keys(updates).length > 0) {
      const { data, error: updateErr } = await admin
        .from("posts")
        .update(updates)
        .eq("id", postId)
        .eq("author_id", user.id)
        .select("*")
        .single();

      if (updateErr || !data) {
        return jsonError("ไม่สามารถแก้ไขโพสต์ได้", 500, "DB_ERROR");
      }
      updatedPost = data;
    }

    if (payload.images !== undefined) {
      const { data: prevImages, error: prevImgErr } = await admin
        .from("post_images")
        .select("storage_path")
        .eq("post_id", postId);

      if (prevImgErr) {
        return jsonError("ไม่สามารถตรวจสอบรูปภาพเดิมของโพสต์ได้", 500, "DB_ERROR");
      }

      const previousPaths = ((prevImages ?? []) as Array<{ storage_path: string }>).map(
        (row) => row.storage_path,
      );

      const { error: delImgErr } = await admin
        .from("post_images")
        .delete()
        .eq("post_id", postId);
      if (delImgErr) {
        return jsonError("ไม่สามารถอัปเดตรูปภาพประกอบได้", 500, "DB_ERROR");
      }

      if (payload.images.length > 0) {
        const rows = payload.images.map((img, idx) => ({
          post_id: postId,
          storage_path: img.storage_path,
          alt_text: img.alt_text,
          sort_order: img.sort_order ?? idx,
        }));
        const { error } = await admin.from("post_images").insert(rows);
        if (error) {
          return jsonError("ไม่สามารถอัปเดตรูปภาพประกอบได้", 500, "DB_ERROR");
        }
      }

      if (previousPaths.length > 0) {
        const retainedPaths = new Set(payload.images.map((img) => img.storage_path));
        const displacedPaths = Array.from(
          new Set(
            previousPaths.filter(
              (oldPath) =>
                !retainedPaths.has(oldPath) &&
                !oldPath.startsWith("/images/") &&
                isOwnedStoragePath(oldPath, user.id, ["png", "jpg", "webp"]),
            ),
          ),
        );

        if (displacedPaths.length > 0) {
          const { error: storageErr } = await admin.storage
            .from(STORAGE_BUCKETS.POST_IMAGES)
            .remove(displacedPaths);
          if (storageErr) {
            console.error(
              "[api/posts/[id] PATCH] displaced post image cleanup error:",
              storageErr.message,
            );
          }
        }
      }
    }

    if (payload.niche_tag_ids !== undefined) {
      const uniqueTagIds = Array.from(new Set(payload.niche_tag_ids));
      await admin.from("post_niche_tags").delete().eq("post_id", postId);
      if (uniqueTagIds.length > 0) {
        const { error } = await admin.from("post_niche_tags").insert(
          uniqueTagIds.map((niche_tag_id) => ({ post_id: postId, niche_tag_id })),
        );
        if (error) {
          return jsonError("ไม่สามารถอัปเดตแท็กกลุ่มเฉพาะได้", 500, "DB_ERROR");
        }
      }
    }

    if (payload.references !== undefined) {
      await admin.from("post_references").delete().eq("post_id", postId);
      if (payload.references.length > 0) {
        const { error } = await admin.from("post_references").insert(
          payload.references.map((ref, index) => ({
            post_id: postId,
            ref_type: ref.ref_type,
            title: ref.title,
            authors: ref.authors,
            publication_year: ref.publication_year,
            source_name: ref.source_name,
            url: ref.url ? sanitizeHttpUrl(ref.url) : null,
            doi: ref.doi,
            notes: ref.notes,
            sort_order: index,
          })),
        );
        if (error) {
          return jsonError("ไม่สามารถอัปเดตแหล่งอ้างอิงได้", 500, "DB_ERROR");
        }
      }
    }

    return jsonOk({ post: updatedPost });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    if (error instanceof JsonBodyError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error("[api/posts/[id] PATCH] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการแก้ไขโพสต์", 500, "INTERNAL_ERROR");
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    // Allow suspended/banned users to erase their own posts (PDPA § 33),
    // while keeping staff moderation deletions blocked if staff is banned/suspended.
    const user = await requireAuthUser({ allowSuspended: true });

    const rl = checkRateLimit("post-delete", user.id, 15, 60_000 * 10);
    if (!rl.allowed) {
      return jsonRateLimited(rl.retryAfterSeconds);
    }

    const { id: rawId } = await context.params;
    const postId = parseUuidParam(rawId);
    if (!postId) {
      return jsonError("รหัสโพสต์ไม่ถูกต้อง", 400, "INVALID_ID");
    }

    const admin = createAdminSupabaseClient();
    const { data: existingPost } = await admin
      .from("posts")
      .select("id, author_id, title")
      .eq("id", postId)
      .maybeSingle();

    if (!existingPost) {
      return jsonError("ไม่พบโพสต์ทริกที่ต้องการลบ", 404, "NOT_FOUND");
    }

    const isOwner = existingPost.author_id === user.id;
    const isRestricted = isUserSuspendedOrBanned({
      is_banned: user.isBanned,
      suspended_until: user.suspendedUntil,
    });
    const isStaffRole = user.role === "admin" || user.role === "sub_admin";
    const isStaff = !isRestricted && isStaffRole;
    if (!isOwner && !isStaff) {
      if (isRestricted && isStaffRole) {
        return jsonError(
          user.isBanned
            ? "บัญชีของคุณถูกระงับการใช้งานถาวร"
            : "บัญชีของคุณถูกระงับสิทธิ์ชั่วคราว จึงไม่สามารถดำเนินการนี้ได้",
          403,
          user.isBanned ? "USER_BANNED" : "USER_SUSPENDED",
        );
      }
      return jsonError("คุณไม่มีสิทธิ์ลบโพสต์นี้", 403, "FORBIDDEN");
    }

    // Collect owned post images for best-effort cleanup (never delete local /images/* paths)
    const { data: postImages } = await admin
      .from("post_images")
      .select("storage_path")
      .eq("post_id", postId);

    const { error: deleteErr } = await admin.from("posts").delete().eq("id", postId);
    if (deleteErr) {
      return jsonError("ไม่สามารถลบโพสต์ได้", 500, "DB_ERROR");
    }

    if (existingPost.author_id && postImages && postImages.length > 0) {
      const storagePaths = (postImages as Array<{ storage_path: string }>)
        .map((img) => img.storage_path)
        .filter((path) =>
          isOwnedStoragePath(path, existingPost.author_id as string, ["png", "jpg", "webp"]),
        );
      if (storagePaths.length > 0) {
        const { error: storageErr } = await admin.storage
          .from(STORAGE_BUCKETS.POST_IMAGES)
          .remove(storagePaths);
        if (storageErr) {
          console.error(
            "[api/posts/[id] DELETE] post image cleanup error:",
            storageErr.message,
          );
        }
      }
    }

    if (!isOwner && isStaff) {
      await writeAuditLog(
        { id: user.id, role: user.role },
        "delete_post",
        "post",
        postId,
        { previous_author_id: existingPost.author_id },
      );
    }

    return jsonOk({ deleted: true, id: postId });
  } catch (error) {
    const authRes = authErrorToResponse(error);
    if (authRes) return authRes;
    console.error("[api/posts/[id] DELETE] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("เกิดข้อผิดพลาดในการลบโพสต์", 500, "INTERNAL_ERROR");
  }
}
