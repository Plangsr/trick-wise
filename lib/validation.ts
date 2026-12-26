import { z } from "zod";
import { APP_LIMITS } from "@/lib/constants";
import { normalizeDoiUrl, sanitizeHttpUrl } from "@/lib/url-safety";

const slugSchema = z
  .string()
  .trim()
  .min(2, "รหัสย่อ (slug) ต้องมีอย่างน้อย 2 ตัวอักษร")
  .max(80, "รหัสย่อ (slug) ต้องไม่เกิน 80 ตัวอักษร")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข และขีดกลาง (-)");

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(600, "ลิงก์ยาวเกินกำหนด")
  .optional()
  .nullable()
  .transform((val) => {
    if (!val) return null;
    return val;
  })
  .refine((val) => val === null || sanitizeHttpUrl(val) !== null, {
    message: "ลิงก์ต้องเป็น URL แบบ http:// หรือ https:// ที่ปลอดภัย",
  })
  .transform((val) => (val ? sanitizeHttpUrl(val) : null));

const optionalDoiSchema = z
  .string()
  .trim()
  .max(200, "DOI ยาวเกินกำหนด")
  .optional()
  .nullable()
  .transform((val) => (val ? val : null))
  .refine((val) => val === null || normalizeDoiUrl(val) !== null, {
    message: "รูปแบบ DOI ไม่ถูกต้อง (เช่น 10.1111/j.1467-9280.2006.01693.x)",
  })
  .transform((val) => (val ? normalizeDoiUrl(val)?.doi ?? null : null));

export const referenceItemSchema = z
  .object({
    ref_type: z.enum(["research", "book", "article", "experience"]),
    title: z.string().trim().min(2, "กรุณาระบุชื่อแหล่งอ้างอิง").max(300),
    authors: z.string().trim().max(300).optional().default(""),
    publication_year: z
      .number()
      .int()
      .min(1800, "ปีที่เผยแพร่ต้องไม่น้อยกว่า 1800")
      .max(2100, "ปีที่เผยแพร่ไม่ถูกต้อง")
      .optional()
      .nullable()
      .default(null),
    source_name: z.string().trim().max(200).optional().default(""),
    url: optionalHttpUrlSchema,
    doi: optionalDoiSchema,
    notes: z.string().trim().max(500).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.ref_type === "research" && !data.url && !data.doi) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["url"],
        message: "แหล่งอ้างอิงประเภทงานวิจัยควรระบุลิงก์ URL หรือ DOI อย่างน้อย 1 รายการ",
      });
    }
  });

const postImageInputSchema = z.object({
  storage_path: z
    .string()
    .trim()
    .min(1, "ระบุที่อยู่รูปภาพไม่ถูกต้อง")
    .max(500),
  alt_text: z.string().trim().max(200).optional().default(""),
  sort_order: z.number().int().min(0).max(APP_LIMITS.MAX_POST_IMAGES - 1).optional(),
});

export const createPostSchema = z.object({
  topic_id: z.string().uuid("กรุณาเลือกหัวข้อเปรียบเทียบที่ถูกต้อง"),
  title: z
    .string()
    .trim()
    .min(4, "ชื่อทริกต้องมีอย่างน้อย 4 ตัวอักษร")
    .max(140, "ชื่อทริกต้องไม่เกิน 140 ตัวอักษร"),
  summary: z
    .string()
    .trim()
    .min(10, "สรุปสั้นต้องมีอย่างน้อย 10 ตัวอักษร")
    .max(400, "สรุปสั้นต้องไม่เกิน 400 ตัวอักษร"),
  steps_markdown: z
    .string()
    .trim()
    .min(20, "ขั้นตอนวิธีทำต้องมีอย่างน้อย 20 ตัวอักษร")
    .max(12000, "เนื้อหาขั้นตอนยาวเกินกำหนด"),
  best_for: z.string().trim().max(500).optional().default(""),
  limitations: z.string().trim().max(500).optional().default(""),
  niche_tag_ids: z
    .array(z.string().uuid())
    .max(APP_LIMITS.MAX_POST_NICHE_TAGS, "เลือกแท็กกลุ่มเฉพาะได้สูงสุด 5 แท็ก")
    .optional()
    .default([]),
  images: z
    .array(postImageInputSchema)
    .max(APP_LIMITS.MAX_POST_IMAGES, "แนบรูปภาพได้สูงสุด 5 รูปต่อโพสต์")
    .optional()
    .default([]),
  references: z
    .array(referenceItemSchema)
    .max(APP_LIMITS.MAX_POST_REFERENCES, "เพิ่มแหล่งอ้างอิงได้สูงสุด 20 รายการ")
    .optional()
    .default([]),
});

export const updatePostSchema = createPostSchema.partial().refine(
  (payload) => Object.keys(payload).length > 0,
  { message: "ต้องมีข้อมูลอย่างน้อย 1 รายการสำหรับแก้ไข" },
);

export const createReviewSchema = z.object({
  practicality_score: z
    .number()
    .int()
    .min(APP_LIMITS.MIN_PRACTICALITY_SCORE)
    .max(APP_LIMITS.MAX_PRACTICALITY_SCORE),
  ease_score: z
    .number()
    .int()
    .min(APP_LIMITS.MIN_PRACTICALITY_SCORE)
    .max(APP_LIMITS.MAX_PRACTICALITY_SCORE),
  tried_and_worked: z.boolean(),
  reviewer_niche_tag_ids: z
    .array(z.string().uuid())
    .max(APP_LIMITS.MAX_REVIEW_NICHE_TAGS, "เลือกบริบทผู้รีวิวได้สูงสุด 5 แท็ก")
    .optional()
    .default([]),
  comment: z.string().trim().max(1500, "ความเห็นต้องไม่เกิน 1,500 ตัวอักษร").optional().default(""),
});

export const createCommentSchema = z.object({
  parent_id: z.string().uuid().optional().nullable().default(null),
  body: z
    .string()
    .trim()
    .min(1, "กรุณาพิมพ์ข้อความความคิดเห็น")
    .max(2000, "ความคิดเห็นต้องไม่เกิน 2,000 ตัวอักษร"),
});

export const proposeTopicSchema = z.object({
  category_id: z.string().uuid("กรุณาเลือกหมวดหมู่ที่ถูกต้อง"),
  slug: slugSchema.optional(),
  title_th: z
    .string()
    .trim()
    .min(2, "ชื่อหัวข้อต้องมีอย่างน้อย 2 ตัวอักษร")
    .max(120, "ชื่อหัวข้อต้องไม่เกิน 120 ตัวอักษร"),
  description: z.string().trim().max(500).optional().default(""),
});

export const expertApplicationSchema = z.object({
  category_id: z.string().uuid("กรุณาเลือกหมวดหมู่ที่ต้องการยื่นรับรอง"),
  headline: z
    .string()
    .trim()
    .min(4, "หัวข้อตำแหน่ง/ความเชี่ยวชาญต้องมีอย่างน้อย 4 ตัวอักษร")
    .max(160, "หัวข้อต้องไม่เกิน 160 ตัวอักษร"),
  credentials_summary: z
    .string()
    .trim()
    .min(20, "กรุณาอธิบายประสบการณ์หรือคุณวุฒิอย่างน้อย 20 ตัวอักษร")
    .max(3000, "คำอธิบายต้องไม่เกิน 3,000 ตัวอักษร"),
  portfolio_url: optionalHttpUrlSchema,
  evidence_paths: z
    .array(z.string().trim().min(1).max(500))
    .max(APP_LIMITS.MAX_EVIDENCE_FILES, "แนบไฟล์หลักฐานได้สูงสุด 5 ไฟล์")
    .optional()
    .default([]),
});

export const expertNoteSchema = z.object({
  note_type: z.enum(["recommended", "caution", "citation_issue", "context"]),
  body: z
    .string()
    .trim()
    .min(10, "หมายเหตุผู้เชี่ยวชาญต้องมีอย่างน้อย 10 ตัวอักษร")
    .max(2000, "หมายเหตุต้องไม่เกิน 2,000 ตัวอักษร"),
});

export const createReportSchema = z.object({
  target_type: z.enum(["post", "comment", "review", "reference"]),
  target_id: z.string().uuid("รหัสรายการที่แจ้งไม่ถูกต้อง"),
  reason: z.string().trim().min(2, "กรุณาเลือกเหตุผล").max(120),
  details: z.string().trim().max(1500, "รายละเอียดต้องไม่เกิน 1,500 ตัวอักษร").optional().default(""),
});

export const adminCategorySchema = z.object({
  slug: slugSchema,
  name_th: z.string().trim().min(1, "กรุณาระบุชื่อหมวดหมู่ภาษาไทย").max(80),
  name_en: z.string().trim().max(80).optional().nullable().default(null),
  description: z.string().trim().max(400).optional().default(""),
  icon_name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9]+$/, "ชื่อไอคอนต้องเป็นตัวอักษรหรือตัวเลขเท่านั้น")
    .optional()
    .default("Layers"),
  sort_order: z.number().int().min(0).max(999).optional().default(0),
  is_active: z.boolean().optional().default(true),
});

export const adminTopicActionSchema = z
  .object({
    topic_id: z.string().uuid(),
    action: z.enum(["approve", "reject", "merge"]),
    merged_into_id: z.string().uuid().optional().nullable().default(null),
  })
  .superRefine((data, ctx) => {
    if (data.action === "merge" && !data.merged_into_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["merged_into_id"],
        message: "กรุณาระบุหัวข้อปลายทางที่ต้องการรวม",
      });
    }
    if (data.action === "merge" && data.merged_into_id === data.topic_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["merged_into_id"],
        message: "ไม่สามารถรวมหัวข้อเข้ากับตัวมันเองได้",
      });
    }
  });

export const adminReportActionSchema = z.object({
  report_id: z.string().uuid(),
  action: z.enum(["resolve", "dismiss"]),
  resolution_note: z.string().trim().max(1000).optional().default(""),
});

export const adminExpertActionSchema = z.object({
  application_id: z.string().uuid(),
  action: z.enum(["approve", "reject", "revoke"]),
  admin_note: z.string().trim().max(1000).optional().default(""),
});

export const adminUserActionSchema = z
  .object({
    user_id: z.string().uuid(),
    action: z.enum(["ban", "unban", "suspend", "set_role", "revoke_expert_domain"]),
    role: z.enum(["user", "sub_admin", "admin"]).optional(),
    suspend_hours: z.number().int().min(1).max(24 * 365).optional(),
    suspend_reason: z.string().trim().max(300).optional(),
    category_id: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === "set_role" && !data.role) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message: "กรุณาระบุบทบาทที่ต้องการกำหนด",
      });
    }
    if (data.action === "suspend" && !data.suspend_hours) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["suspend_hours"],
        message: "กรุณาระบุจำนวนชั่วโมงที่ต้องการระงับสิทธิ์ชั่วคราว",
      });
    }
    if (data.action === "revoke_expert_domain" && !data.category_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category_id"],
        message: "กรุณาระบุหมวดหมู่ที่ต้องการเพิกถอนสิทธิ์ผู้เชี่ยวชาญ",
      });
    }
  });

export const adminSiteSettingsSchema = z
  .object({
    site_name: z.string().trim().min(1).max(80),
    site_tagline: z.string().trim().min(1).max(200),
    announcement_enabled: z.boolean(),
    announcement_text: z.string().trim().max(400),
    hero_title: z.string().trim().min(2).max(160),
    hero_subtitle: z.string().trim().min(2).max(400),
    bayesian_m: z.number().min(1).max(100),
    hidden_gem_min_reviews: z.number().int().min(1).max(100),
    hidden_gem_max_reviews: z.number().int().min(1).max(500),
    hidden_gem_min_score: z.number().min(1).max(5),
    allow_new_posts: z.boolean(),
    allow_expert_applications: z.boolean(),
    allow_comments: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.hidden_gem_max_reviews < data.hidden_gem_min_reviews) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hidden_gem_max_reviews"],
        message: "จำนวนรีวิวสูงสุดของ Hidden Gem ต้องไม่น้อยกว่าจำนวนรีวิวต่ำสุด",
      });
    }
  });

export const adminPostActionSchema = z.object({
  post_id: z.string().uuid(),
  action: z.enum(["publish", "hide", "remove"]),
  moderation_note: z.string().trim().max(500).optional().default(""),
});

export const updateProfileSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(2, "ชื่อแสดงผลต้องมีอย่างน้อย 2 ตัวอักษร")
      .max(80, "ชื่อแสดงผลต้องไม่เกิน 80 ตัวอักษร")
      .optional(),
    bio: z.string().trim().max(500, "คำแนะนำตัวต้องไม่เกิน 500 ตัวอักษร").optional(),
    avatar_storage_path: z.string().trim().min(1).max(500).nullable().optional(),
    clear_avatar: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.display_name !== undefined ||
      data.bio !== undefined ||
      data.avatar_storage_path !== undefined ||
      data.clear_avatar !== undefined,
    { message: "ต้องมีข้อมูลอย่างน้อย 1 รายการสำหรับแก้ไขโปรไฟล์" },
  );
