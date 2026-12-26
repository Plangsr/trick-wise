import type {
  ExpertApplicationStatus,
  ExpertNoteType,
  PostSortMode,
  PostStatus,
  ReferenceType,
  ReportStatus,
  ReportTargetType,
  SiteSettings,
  TopicStatus,
  UserRole,
} from "@/types/domain";

export const APP_LIMITS = {
  MAX_POST_IMAGES: 5,
  MAX_POST_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_EVIDENCE_FILES: 5,
  MAX_EVIDENCE_FILE_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_POST_REFERENCES: 20,
  MAX_POST_NICHE_TAGS: 5,
  MAX_REVIEW_NICHE_TAGS: 5,
  MIN_PRACTICALITY_SCORE: 1,
  MAX_PRACTICALITY_SCORE: 5,
  DEFAULT_PAGE_SIZE: 12,
  MAX_PAGE_SIZE: 50,
} as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const ALLOWED_EVIDENCE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;

export const STORAGE_BUCKETS = {
  POST_IMAGES: "post-images",
  EXPERT_EVIDENCE: "expert-evidence",
} as const;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: 1,
  site_name: "TrickWise",
  site_tagline: "เปรียบเทียบทริกที่ใช้ได้จริง ด้วยคะแนนจากคนลองจริงและมุมมองผู้เชี่ยวชาญ",
  announcement_enabled: false,
  announcement_text: "",
  hero_title: "เลือกทริกที่ใช่สำหรับคุณ ไม่ใช่แค่ทริกที่ดังที่สุด",
  hero_subtitle:
    "เปรียบเทียบวิธีในหัวข้อเดียวกัน แยกคะแนนเสียงส่วนมาก วิธีนอกกระแสที่เหมาะเฉพาะกลุ่ม และความเห็นผู้เชี่ยวชาญอย่างโปร่งใส พร้อมโครงสร้างแหล่งอ้างอิงที่ตรวจสอบได้",
  bayesian_m: 5,
  hidden_gem_min_reviews: 2,
  hidden_gem_max_reviews: 15,
  hidden_gem_min_score: 4.2,
  allow_new_posts: true,
  allow_expert_applications: true,
  allow_comments: true,
  updated_by: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  user: "สมาชิก",
  sub_admin: "ผู้ดูแลรอง (Sub-Admin)",
  admin: "ผู้ดูแลระบบหลัก (Admin)",
};

export const REFERENCE_TYPE_LABELS: Record<ReferenceType, string> = {
  research: "งานวิจัย",
  book: "หนังสือ",
  article: "บทความ",
  experience: "ประสบการณ์ตรง",
};

export const EXPERT_NOTE_TYPE_LABELS: Record<ExpertNoteType, string> = {
  recommended: "แนะนำให้ลอง",
  caution: "ข้อควรระวัง",
  citation_issue: "ประเด็นแหล่งอ้างอิง",
  context: "บริบทเพิ่มเติม",
};

export const SORT_MODE_LABELS: Record<PostSortMode, { label: string; description: string }> = {
  majority: {
    label: "เสียงส่วนมาก (Bayesian)",
    description: "วิธีที่คนจำนวนมากลองแล้วได้ผลสม่ำเสมอ",
  },
  niche: {
    label: "นอกกระแส / Hidden Gem",
    description: "รีวิวยังไม่เยอะ แต่ได้ผลสูงมากในกลุ่มเฉพาะ",
  },
  expert: {
    label: "มุมมองผู้เชี่ยวชาญ",
    description: "จัดเรียงตามคะแนนจากผู้เชี่ยวชาญที่ผ่านการรับรองในหมวดนี้",
  },
  references: {
    label: "มีแหล่งอ้างอิงครบ",
    description: "เรียงตามจำนวนงานวิจัยและแหล่งอ้างอิง (ไม่เพิ่มคะแนนรีวิวอัตโนมัติ)",
  },
  newest: {
    label: "ล่าสุด",
    description: "โพสต์ทริกที่เผยแพร่ใหม่ล่าสุด",
  },
};

export const TOPIC_STATUS_LABELS: Record<TopicStatus, string> = {
  approved: "อนุมัติแล้ว",
  pending: "รอตรวจสอบ",
  merged: "รวมหัวข้อแล้ว",
  rejected: "ไม่อนุมัติ",
};

export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  published: "เผยแพร่",
  hidden: "ซ่อนชั่วคราว",
  removed: "ลบแล้ว",
};

export const EXPERT_APPLICATION_STATUS_LABELS: Record<ExpertApplicationStatus, string> = {
  pending: "รอตรวจสอบ",
  approved: "อนุมัติแล้ว",
  rejected: "ปฏิเสธ",
  revoked: "เพิกถอนสิทธิ์",
};

export const REPORT_TARGET_TYPE_LABELS: Record<ReportTargetType, string> = {
  post: "โพสต์ทริก",
  comment: "ความคิดเห็น",
  review: "รีวิว/คะแนน",
  reference: "แหล่งอ้างอิง",
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: "รอตรวจสอบ",
  resolved: "ดำเนินการแล้ว",
  dismissed: "ยกคำร้อง",
};

export const REPORT_REASONS = [
  "ข้อมูลผิดพลาดหรืออาจก่อให้เกิดอันตราย",
  "แหล่งอ้างอิงไม่ถูกต้องหรือเชื่อมโยงไม่ตรงเนื้อหา",
  "โฆษณาแฝง สแปม หรือขายสินค้า",
  "คัดลอกเนื้อหาโดยไม่ให้เครดิต",
  "เนื้อหาไม่สุภาพหรือโจมตีผู้อื่น",
  "จัดหมวดหมู่หรือหัวข้อไม่ตรงกับวิธี",
  "อื่นๆ",
] as const;

export const DEMO_MODE_LABEL = "โหมดสาธิต UI";
export const DEMO_POST_BADGE_LABEL = "ตัวอย่างเริ่มต้น";
