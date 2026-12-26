# TrickWise

ชุมชนเปรียบเทียบทริกและเทคนิคที่ใช้ได้จริง (ภาษาไทย) โดยแยกคะแนนเสียงส่วนมาก วิธีนอกกระแส (Hidden Gem) และมุมมองผู้เชี่ยวชาญออกจากกันอย่างโปร่งใส

> **สถานะโครงสร้างพื้นฐาน (Supabase Free Tier):** ขณะนี้บัญชี Supabase Free Tier มีโควต้าโปรเจกต์ที่เปิดใช้งานพร้อมกันสูงสุด **2 โปรเจกต์** ทำให้ยังต้องจัดการโควต้าก่อนสร้างโปรเจกต์จริงและรัน migration (`supabase/schema.sql` และ `supabase/seed.sql`) — เมื่อยังไม่ตั้งค่าตัวแปร Supabase ใน `.env.local` แอปจะทำงานใน **โหมดสาธิต UI** (`lib/demo-fallback.ts`) อัตโนมัติ ดูขั้นตอนส่งมอบทั้งหมดได้ที่ [`docs/HANDOFF_CHECKLIST.md`](docs/HANDOFF_CHECKLIST.md)

## ภาพรวมและแนวคิดหลัก (Core Features)

- **จัดอันดับเสียงส่วนมาก (`sort=majority` — Bayesian + Wilson LB):**
  - คำนวณค่าเฉลี่ยถ่วงน้ำหนักจากคะแนนใช้งานได้จริง 70% และความง่ายในการทำตาม 30% (`0.7 * avgPracticality + 0.3 * avgEase`) ใน [`lib/ranking.ts`](lib/ranking.ts)
  - ใช้สูตร **Bayesian Weighted Rating** `WR = (v / (v + m)) * R + (m / (v + m)) * C` (ค่าเริ่มต้น `bayesian_m = 5`) ป้องกันโพสต์ที่มี 1–2 รีวิวสุดโต่งแซงวิธีที่ผ่านการพิสูจน์ซ้ำ
  - แสดงอัตราได้ผลจริงด้วย **Wilson Score Lower Bound** (95% confidence, `z = 1.96`) บนค่า `tried_and_worked`
- **วิธีนอกกระแส / Hidden Gem (`sort=niche`):**
  - คัดเลือกทริกที่จำนวนรีวิวยังไม่สูงแต่ได้คะแนนดีตามเกณฑ์ในตาราง `site_settings` (`hidden_gem_min_reviews = 2`, `hidden_gem_max_reviews = 15`, `hidden_gem_min_score = 4.2`)
  - รองรับการกรองและเทียบคะแนนย่อยตาม `niche_tags` (10 แท็กเริ่มต้น)
- **มุมมองผู้เชี่ยวชาญแยกชัดเจน (`sort=expert`):**
  - แยกคะแนนและหมายเหตุผู้เชี่ยวชาญ (`expert_notes`: `recommended`, `caution`, `citation_issue`, `context`) ออกจากการโหวตทั่วไป ผู้เชี่ยวชาญจะได้รับสิทธิ์รายหมวดผ่าน `expert_domains` หลัง Admin อนุมัติคำขอ และสามารถเพิ่ม (`POST /api/posts/[id]/expert-notes`) หรือลบหมายเหตุของตนเอง (`DELETE /api/expert-notes/[id]`, รองรับการลบโดย staff เมื่อผิดกติกา) ได้
- **ตัวกรองงานวิจัย/แหล่งอ้างอิงแบบไม่บวกคะแนนอัตโนมัติ (Zero Automatic Boost):**
  - รองรับตัวกรอง `hasResearch=true` และการเรียงตาม `sort=references` (`post_references` ประเภท `research`, `book`, `article`, `experience`)
  - การแนบงานวิจัยหรือแหล่งอ้างอิง **ไม่มีผลเพิ่ม** ต่อ `weightedMean`, `bayesianScore` หรือ `wilsonLowerBound`
- **โพสต์สไตล์ Facebook Multi-Image, Lightbox & การแก้ไขโพสต์โดยผู้เขียน:**
  - แนบรูปภาพประกอบได้สูงสุด **5 รูปต่อโพสต์** (บังคับทั้งฝั่ง API และ Database Trigger `enforce_max_post_images`) และผู้เขียนสามารถแก้ไขโพสต์ รูปภาพ แท็ก และแหล่งอ้างอิงของตนเองได้ที่หน้า `/posts/[id]/edit` (`PATCH /api/posts/[id]`)
  - แสดงผลแบบ Collage Grid (`1` รูป `16:9`, `2+` รูป `2` คอลัมน์, `3` รูปวางรูปแรกเต็มแถว) พร้อม Lightbox รองรับคีย์บอร์ด (`Escape`, `ArrowLeft`, `ArrowRight`) ใน [`app/components/PostDetailClient.tsx`](app/components/PostDetailClient.tsx)
  - อัปโหลดเข้าพื้นที่สาธารณะ `post-images` พร้อมตรวจสอบ magic bytes จริง (PNG/JPEG/WebP ≤ 5 MB)
- **ความคิดเห็นแบบ Flat Comments:**
  - หน้าโพสต์ [`app/components/PostDetailClient.tsx`](app/components/PostDetailClient.tsx) แสดงรายการถาม–ตอบ/ความคิดเห็นแบบเรียบ (flat list) เรียงต่อกันอ่านง่าย (โครงสร้างตาราง `comments` และ `POST /api/posts/[id]/comments` รองรับคอลัมน์ `parent_id` สำหรับขยายผลในอนาคต)
- **สิทธิ์ผู้ใช้งาน 3 ระดับ (Server-Side RBAC):**
  - `user`, `sub_admin`, `admin` ตรวจสอบฝั่งเซิร์ฟเวอร์แบบ fail-closed ผ่าน `requireAuthUser`, `requireStaff`, `requireAdmin` ใน [`lib/auth.ts`](lib/auth.ts)
  - `sub_admin` ดูแลรายงาน หัวข้อ โพสต์ ความคิดเห็น รีวิวที่ผิดกติกา (`DELETE /api/admin/reviews/[id]`) และบัญชี `user` ได้เท่านั้น ไม่สามารถเปลี่ยนบทบาท, เพิกถอนสิทธิ์ผู้เชี่ยวชาญ, เข้าถึง `expert-evidence`, แก้ไข `site_settings`, จัดการหมวดหมู่/แท็ก หรือดู `admin_audit_logs`
  - รายละเอียดเมทริกซ์สิทธิ์ดูได้ที่ [`docs/SECURITY_AND_ENV_POLICY.md`](docs/SECURITY_AND_ENV_POLICY.md)
- **Admin CMS (`site_settings`):**
  - จัดการข้อความแบรนด์ (`site_name`, `site_tagline`), แบนเนอร์ประกาศ (`announcement_enabled`, `announcement_text`), หัวข้อหน้าแรก (`hero_title`, `hero_subtitle`), ค่าคงที่สูตรจัดอันดับ (`bayesian_m`, `hidden_gem_*`), และสวิตช์เปิด–ปิดฟีเจอร์ (`allow_new_posts`, `allow_expert_applications`, `allow_comments`)
- **ศูนย์รวมโปรไฟล์ กิจกรรมส่วนตัว & สิทธิ PDPA (`/profile` & `/privacy`):**
  - หน้าประกาศคุ้มครองข้อมูลส่วนบุคคล [`/privacy`](app/privacy/page.tsx) (PDPA § 23, ผู้ประมวลผลข้อมูล § 28, คำเตือนข้อมูลเมตา EXIF/GPS และข้อมูลอ่อนไหว § 26)
  - ตาราง `profiles` **ไม่มีคอลัมน์ `email`** และไม่เปิดเผยอีเมลสมาชิกใน API สาธารณะ
  - ไฟล์หลักฐานผู้เชี่ยวชาญเก็บใน Bucket ส่วนตัว `expert-evidence` (PNG/JPEG/WebP/PDF ≤ 10 MB) เปิดดูได้เฉพาะ `admin` ผ่าน Signed URL อายุ `60` วินาที พร้อมบันทึก `admin_audit_logs` แบบ strict
  - หน้า [`/profile`](app/profile/page.tsx) เป็นศูนย์รวมกิจกรรมและสิทธิเจ้าของข้อมูล: รองรับอัปโหลด/เปลี่ยน/ลบรูปโปรไฟล์ (Avatar upload ผ่าน magic-byte validation), แก้ไข `display_name` / `bio`, แสดงตัวเลขสถิติ KPI และรายการเนื้อหาของตนเองครบชุด (โพสต์ของฉันพร้อมลิงก์แก้ไข `/posts/[id]/edit`, รีวิว, ความคิดเห็น, หมายเหตุผู้เชี่ยวชาญ, หัวข้อที่เสนอ และประวัติคำขอผู้เชี่ยวชาญ) รวมถึงการลบบัญชีถาวร (ลบไฟล์ใน `expert-evidence` แบบแบ่งชุด 100 ไฟล์ และยกเลิกก่อนลบบัญชีหากลบไฟล์ไม่สำเร็จ) ผ่าน `GET /api/profile`, `PATCH /api/profile` และ `DELETE /api/profile` (อนุญาตบัญชีที่ถูกระงับอ่าน/ลบบัญชีตนเองตามสิทธิ PDPA § 30 และ § 33)
- **ระบบยืนยันตัวตน & Auth Callback ที่ทนทาน (Google OAuth + Email Confirmation):**
  - [`/auth/callback`](app/auth/callback/route.ts) รองรับทั้งการแลก PKCE `code` (`exchangeCodeForSession`) และการยืนยันลิงก์อีเมลแบบ `token_hash` (`verifyOtp`) พร้อมสร้าง/ซิงก์โปรไฟล์และ bootstrap สิทธิ์ `ADMIN_EMAILS` เมื่อยืนยันอีเมลแล้ว
  - รองรับการดักและส่งต่อพารามิเตอร์ยืนยันตัวตนที่ตกลงหน้าแรก `/?code=...` หรือ `/?token_hash=...&type=...` เข้าสู่ `/auth/callback` อย่างปลอดภัย
- **CI/CD & Discord Deploy Notifications:**
  - Workflow [`.github/workflows/discord-notify.yml`](.github/workflows/discord-notify.yml) รัน `npm ci`, `npm run typecheck`, `npm run security:scan`, `npm test`, และ `npm run build` เมื่อ push เข้า `main` หรือ `dev`
  - ส่ง Discord embed สถานะ `SUCCESS` / `FAILED` ผ่าน [`.github/scripts/notify-discord.mjs`](.github/scripts/notify-discord.mjs) (HTTPS + host allowlist + `/api/webhooks/` validation, timeout `10s`, response draining, retry สูงสุด 1 ครั้งเมื่อ `429`/`5xx` โดยจำกัด `Retry-After`, และตัดความยาวข้อความอย่างปลอดภัย) — หากยังไม่ตั้งค่า `DISCORD_WEBHOOK` จะ exit `0` เพื่อให้ CI รอบแรกผ่าน cleanly

## เทคโนโลยีหลัก (Tech Stack)

- **Framework:** Next.js `15` (App Router), React `18`, TypeScript `5`
- **Styling & Fonts:** Tailwind CSS `3`, `lucide-react`, `@fontsource/ibm-plex-sans-thai`, `@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono`
- **Validation:** `zod` (ตรวจ payload API และ schema ฝั่งเซิร์ฟเวอร์)
- **Backend / Database / Auth / Storage:** Supabase (`@supabase/ssr`, `@supabase/supabase-js`) ผ่าน Server API Proxy (`SUPABASE_SERVICE_ROLE_KEY`) โดยเปิด RLS ทุกตารางและปิดสิทธิ์เข้าถึงตรงจาก `anon`/`authenticated`
- **Testing & Security Scan:** Node.js built-in test runner (`node --test`) และสแกนความปลอดภัยแบบ static ใน [`scripts/security-scan.mjs`](scripts/security-scan.mjs)

## การติดตั้งและรันในเครื่อง (Local Setup)

1. ติดตั้งแพ็กเกจ (ต้องใช้ Node.js 20 ตามที่ CI กำหนด):

   ```bash
   npm ci
   ```

2. คัดลอกไฟล์ตัวแปรสภาพแวดล้อมตัวอย่างเป็น `.env.local` (ห้าม commit `.env.local` ขึ้น Git):

   ```bash
   cp .env.example .env.local
   ```

   กรอกค่าตามรายการในหัวข้อถัดไป หรือปล่อยเป็นค่า placeholder ชั่วคราวเพื่อเปิดใช้งานใน **โหมดสาธิต UI** (แสดงข้อมูลตัวอย่าง 8 โพสต์ 6 หมวดหมู่ 12 หัวข้อ โดยไม่ต้องเชื่อมต่อฐานข้อมูล)

3. เตรียมฐานข้อมูล Supabase (เมื่อแก้โควต้าโปรเจกต์เรียบร้อยแล้ว):
   - เปิด **SQL Editor** ใน Supabase Dashboard
   - รัน [`supabase/schema.sql`](supabase/schema.sql) (idempotent — สร้าง 16 ตาราง, indexes, triggers, RLS, และ Storage buckets `post-images` / `expert-evidence`)
   - รัน [`supabase/seed.sql`](supabase/seed.sql) (idempotent — เติม `site_settings`, 6 categories, 12 approved topics, 10 niche tags, 8 demo posts และ 14 post references)

4. รันเซิร์ฟเวอร์พัฒนา:

   ```bash
   npm run dev
   ```

   เปิดเบราว์เซอร์ที่ `http://127.0.0.1:3000` (ตามสคริปต์ `dev` ใน [`package.json`](package.json))

## ตัวแปรสภาพแวดล้อม (Environment Variables)

อ้างอิงชื่อตัวแปรจาก [`.env.example`](.env.example) เท่านั้น ห้ามฝังค่าจริงหรือ fallback secret ในโค้ด:

| ตัวแปร | ขอบเขต | จำเป็นหรือไม่ | คำอธิบาย |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | ใช่ (โหมดเชื่อมต่อ DB) | URL โปรเจกต์ Supabase (เช่น `https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | ใช่ (โหมดเชื่อมต่อ DB) | Public Anon Key ของ Supabase สำหรับ SSR Auth session |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | ใช่ (โหมดเชื่อมต่อ DB) | Service Role Key สำหรับ Server API Proxy (ห้ามใส่ prefix `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_APP_URL` | Client/Server & GitHub Actions Variable (optional) | แนะนำ | URL หลักของแอป (เช่น `http://127.0.0.1:3000` หรือ `https://trick-wise.vercel.app`) ใช้สร้าง OAuth callback และลิงก์ใน Discord embed |
| `ADMIN_EMAILS` | **Server-only (bootstrap)** | แนะนำ | รายการอีเมล Admin คั่นด้วยเครื่องหมายจุลภาค (`,`) เช่น `<your-admin-email>` ใช้ bootstrap สิทธิ์ `admin` เมื่อยืนยันอีเมลแล้วเท่านั้น |
| `DISCORD_WEBHOOK` | **GitHub Actions Secret** | ไม่บังคับ | Webhook URL ของ Discord สำหรับ [`.github/scripts/notify-discord.mjs`](.github/scripts/notify-discord.mjs) เท่านั้น (ไม่ต้องตั้งค่าใน runtime ของแอป) |

## การตั้งค่า Supabase URL Configuration & Google OAuth

เมื่อเปิดใช้งานจริงบน Production (`https://trick-wise.vercel.app`) ต้องตั้งค่า **Supabase Dashboard → Authentication → URL Configuration** ดังนี้:

- **Site URL:** เปลี่ยนจากค่าเริ่มต้น `http://localhost:3000` ของ Supabase เป็น **`https://trick-wise.vercel.app`**
  - *เหตุผลสำคัญ:* หากปล่อย **Site URL** เป็น `http://localhost:3000` บริการ Supabase GoTrue จะ redirect ผู้ใช้หลังล็อกอิน Google OAuth หรือกดลิงก์ยืนยันอีเมลกลับไปที่ `http://localhost:3000/?code=...` ทำให้เกิดข้อผิดพลาด **`ERR_CONNECTION_REFUSED`** บนเบราว์เซอร์ของผู้ใช้
- **Redirect URLs:** เพิ่มรายการอนุญาตให้ครบทั้ง Production และ Local development:
  - `https://trick-wise.vercel.app/**`
  - `https://trick-wise.vercel.app/auth/callback`
  - `http://127.0.0.1:3000/**`
  - `http://localhost:3000/**`

ดูขั้นตอนตั้งค่า Google Cloud OAuth Client และการตรวจรับฉบับเต็มได้ที่ [`docs/HANDOFF_CHECKLIST.md`](docs/HANDOFF_CHECKLIST.md)

## คำสั่งตรวจสอบ (Verification Commands)

รันชุดตรวจสอบให้ผ่านครบก่อน push ขึ้น `main` หรือ `dev`:

```bash
npm run typecheck
npm run security:scan
npm test
npm run build
```

คำสั่งเสริมที่มีใน [`package.json`](package.json):

- `npm run lint` — ตรวจสอบ ESLint ของ Next.js
- `npm run start` — รัน production build บน `127.0.0.1`

## โครงสร้างโปรเจกต์ (Project Structure)

```text
TrickWise/
├── .github/
│   ├── scripts/notify-discord.mjs   # Discord CI/CD notifier (SSRF guard, timeout, retry)
│   └── workflows/discord-notify.yml # GitHub Actions CI & Discord status workflow
├── app/
│   ├── page.tsx                     # / — หน้าสำรวจและจัดอันดับ (majority / niche / expert / references / newest)
│   ├── topics/page.tsx              # /topics — รายการหัวข้อเปรียบเทียบและเสนอหัวข้อใหม่
│   ├── experts/page.tsx             # /experts — รายชื่อผู้เชี่ยวชาญรับรองและฟอร์มสมัคร
│   ├── submit/page.tsx              # /submit — สร้างโพสต์ทริกพร้อมอัปโหลดรูปและแหล่งอ้างอิง
│   ├── posts/[id]/
│   │   ├── page.tsx                 # /posts/[id] — รายละเอียดโพสต์ Collage/Lightbox รีวิว คอมเมนต์
│   │   └── edit/page.tsx            # /posts/[id]/edit — แก้ไขโพสต์ทริกโดยผู้เขียน
│   ├── profile/page.tsx             # /profile — ศูนย์รวมกิจกรรม (KPI, โพสต์/รีวิว/คอมเมนต์/หมายเหตุ/หัวข้อ/คำขอ), อัปโหลดรูปโปรไฟล์ & PDPA
│   ├── privacy/page.tsx             # /privacy — ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA § 23)
│   ├── admin/page.tsx               # /admin — แดชบอร์ดจัดการเนื้อหา สมาชิก CMS และ Audit Logs
│   ├── auth/
│   │   ├── login/page.tsx           # /auth/login — เข้าสู่ระบบ (Email / Google OAuth)
│   │   ├── register/page.tsx        # /auth/register — สมัครสมาชิกพร้อมยินยอม PDPA
│   │   └── callback/route.ts        # GET /auth/callback — แลก OAuth PKCE code / token_hash & bootstrap โปรไฟล์
│   ├── robots.ts                    # robots.txt rules (disallow /admin, /api/, /profile, /submit, /auth/)
│   ├── components/                  # UI components (ExploreBoard, PostDetailClient, ProfileClient, Admin*, etc.)
│   └── api/                         # Server API Proxy routes (ดูตารางด้านล่าง)
├── lib/                             # auth, ranking, image-validation, url-safety, rate-limit, validation, server-data, demo-fallback
│   └── supabase/                    # env.ts, browser.ts, server.ts
├── middleware.ts                    # รีเฟรช Supabase SSR session cookie & ส่งต่อ root /?code=... หรือ token_hash ไป /auth/callback
├── next.config.mjs                  # CSP, HSTS, X-Frame-Options, API no-store headers
├── supabase/
│   ├── schema.sql                   # 16 ตาราง, triggers, indexes, RLS, 2 storage buckets
│   └── seed.sql                     # ข้อมูลเริ่มต้น idempotent
├── scripts/
│   ├── run-tests.mjs                # ตัวรันชุดทดสอบอัตโนมัติ (node --test)
│   └── security-scan.mjs            # ตัวสแกน secrets, unsafe code และ tracked .env*
├── tests/
│   ├── discord_notifier.test.mjs
│   ├── ranking_and_safety.test.mjs
│   ├── rbac_and_static_audit.test.mjs
│   └── uploads_and_ratelimit.test.mjs
├── docs/
│   ├── HANDOFF_CHECKLIST.md         # คู่มือขั้นตอนส่งมอบและตั้งค่าจริงสำหรับเจ้าของโปรเจกต์
│   └── SECURITY_AND_ENV_POLICY.md   # นโยบายความปลอดภัย RBAC และ ENV
├── AGENTS.md                        # กฎการทำงานของ Agent ใน repository นี้
└── .env.example                     # แม่แบบตัวแปรสภาพแวดล้อม
```

### สรุป API Routes (`app/api/`)

| หมวด | Route | HTTP Methods (ตรวจสอบจากไฟล์จริง) | การควบคุมสิทธิ์ |
| :--- | :--- | :--- | :--- |
| Public / Auth | `/api/meta`, `/api/experts` | `GET` | สาธารณะ |
| Public / Auth | `/api/auth/me` | `GET` | คืนข้อมูลเซสชันปัจจุบัน (ไม่คืนอีเมล) |
| Public / Auth | `/api/auth/logout` | `POST` | ออกจากระบบและล้าง cookie |
| Posts & Content | `/api/posts` | `GET`, `POST` | `GET` สาธารณะ / `POST` `requireAuthUser` |
| Posts & Content | `/api/posts/[id]` | `GET`, `PATCH`, `DELETE` | `GET` สาธารณะ / `PATCH`,`DELETE` `requireAuthUser` |
| Posts & Content | `/api/posts/[id]/reviews` | `POST`, `DELETE` | `requireAuthUser` |
| Posts & Content | `/api/posts/[id]/comments` | `POST` | `requireAuthUser` |
| Posts & Content | `/api/posts/[id]/expert-notes` | `POST` | `requireAuthUser` (ตรวจ `expert_domains` / `admin`) |
| Posts & Content | `/api/expert-notes/[id]` | `DELETE` | `requireAuthUser` (ผู้เชี่ยวชาญเจ้าของหมายเหตุ / staff) |
| Posts & Content | `/api/comments/[id]` | `DELETE` | `requireAuthUser` (เจ้าของ / staff) |
| Topics & Reports | `/api/topics` | `GET`, `POST` | `GET` สาธารณะ / `POST` `requireAuthUser` |
| Topics & Reports | `/api/reports` | `POST` | `requireAuthUser` |
| Profile (PDPA) | `/api/profile` | `GET`, `PATCH`, `DELETE` | `requireAuthUser` (`GET` คืนโปรไฟล์ + สถิติ KPI และกิจกรรมของตนเอง, `PATCH` แก้ข้อมูล/รูปโปรไฟล์, `GET`/`DELETE` ใช้ `allowSuspended: true` ตาม PDPA § 30 / § 33) |
| Experts | `/api/experts/applications` | `GET`, `POST` | `requireAuthUser` |
| Experts | `/api/experts/applications/[id]` | `DELETE` | `requireAuthUser` (เจ้าของคำขอ) |
| Uploads | `/api/uploads/post-image`, `/api/uploads/evidence` | `POST` | `requireAuthUser` + magic-byte validation + rate limit (`post-image` รองรับรูปประกอบโพสต์และรูปโปรไฟล์) |
| Admin / Staff | `/api/admin/overview`, `/api/admin/reports`, `/api/admin/topics`, `/api/admin/posts`, `/api/admin/users` | `GET`, `PATCH` (overview: `GET`) | `requireStaff` (จำกัด action ระดับสูงเฉพาะ `admin`) |
| Admin / Staff | `/api/admin/comments/[id]` | `PATCH` | `requireStaff` |
| Admin / Staff | `/api/admin/reviews/[id]` | `DELETE` | `requireStaff` (ลบรีวิวที่ผิดกติกาพร้อมบันทึก Audit Log) |
| Admin Only | `/api/admin/settings`, `/api/admin/experts` | `GET`, `PATCH` | `requireAdmin` |
| Admin Only | `/api/admin/experts/[id]/evidence`, `/api/admin/audit-logs` | `GET` | `requireAdmin` (signed URL 60s + strict audit log) |
| Admin Only (Write) | `/api/admin/categories`, `/api/admin/niche-tags` | `GET` (`requireStaff`), `POST` (`requireAdmin`) | `requireStaff` / `requireAdmin` |
| Admin Only (Write) | `/api/admin/categories/[id]`, `/api/admin/niche-tags/[id]` | `PATCH`, `DELETE` | `requireAdmin` |

### ตารางฐานข้อมูล (`supabase/schema.sql` — 16 ตาราง, เปิด RLS ทุกตาราง)

1. `profiles` (ไม่มีคอลัมน์ `email`)
2. `categories`
3. `topics`
4. `niche_tags`
5. `posts`
6. `post_images`
7. `post_niche_tags`
8. `post_references`
9. `reviews`
10. `comments`
11. `expert_applications`
12. `expert_domains`
13. `expert_notes`
14. `reports`
15. `site_settings`
16. `admin_audit_logs`

Storage Buckets: `post-images` (public read, `5 MB`, PNG/JPEG/WebP) และ `expert-evidence` (private, `10 MB`, PNG/JPEG/WebP/PDF)

## ข้อจำกัดและเอกสารที่เกี่ยวข้อง

- **Supabase Free Tier Quota:** บัญชี Free Tier สร้างโปรเจกต์ที่ active ได้พร้อมกันไม่เกิน 2 โปรเจกต์ หากต้องการเชื่อมต่อฐานข้อมูลจริงต้อง pause/delete โปรเจกต์เดิมที่ไม่ใช้หรืออัปเกรดแพลนก่อน (ดู [`docs/HANDOFF_CHECKLIST.md`](docs/HANDOFF_CHECKLIST.md))
- **Rate Limiter:** ตัวจำกัดอัตราคำขอใน [`lib/rate-limit.ts`](lib/rate-limit.ts) ทำงานระดับ process/instance (หากขยายหลาย serverless instances ในอนาคตสามารถต่อยอดเป็น Redis/shared store ได้)
- **เอกสารที่เกี่ยวข้อง:**
  - [`docs/HANDOFF_CHECKLIST.md`](docs/HANDOFF_CHECKLIST.md) — ขั้นตอนตั้งค่าจริงและการตรวจรับก่อนเปิดใช้งาน
  - [`docs/SECURITY_AND_ENV_POLICY.md`](docs/SECURITY_AND_ENV_POLICY.md) — นโยบายความปลอดภัย RBAC, Storage, PDPA และ CI/CD
  - [`AGENTS.md`](AGENTS.md) — กฎปฏิบัติสำหรับ Agent และ Verification Gate
