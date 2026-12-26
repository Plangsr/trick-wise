# TrickWise — Handoff Checklist

คู่มือขั้นตอนที่เจ้าของโปรเจกต์ต้องดำเนินการเองเพื่อเปิดใช้งาน TrickWise บนสภาพแวดล้อมจริง (Supabase + GitHub + Vercel + Google OAuth + Discord CI/CD)

> **ข้อควรระวังด้านความปลอดภัย:** ห้ามนำค่า Secret, Service Role Key, OAuth Client Secret, `DISCORD_WEBHOOK` หรืออีเมลจริงมาวางในไฟล์โค้ด เอกสาร Markdown หรือคอมมิตขึ้น Git ให้ตั้งค่าผ่าน Dashboard / Secrets Manager เท่านั้น (อ้างอิง [`SECURITY_AND_ENV_POLICY.md`](SECURITY_AND_ENV_POLICY.md))

---

## 1. แก้โควต้า Supabase Free Tier และรันฐานข้อมูล

Supabase Free Tier จำกัดจำนวนโปรเจกต์ที่ **Active พร้อมกันสูงสุด 2 โปรเจกต์**

- [ ] เปิด [Supabase Dashboard](https://supabase.com/dashboard) และตรวจสอบโปรเจกต์ที่กำลังทำงานอยู่
- [ ] แก้ข้อจำกัด 2-active-project โดยเลือกอย่างใดอย่างหนึ่ง:
  - **ทางเลือก A (แนะนำสำหรับ Free Tier):** ลบหรือ Pause โปรเจกต์เก่าที่ไม่ได้ใช้งานแล้ว เช่น `Mind-Care` หรือ `Data Were House` (ตรวจสอบให้แน่ใจก่อนว่าสำรองข้อมูลสำคัญแล้ว)
  - **ทางเลือก B:** อัปเกรดองค์กรเป็นแพลนที่รองรับโปรเจกต์เพิ่มเติม
- [ ] สร้างโปรเจกต์ Supabase ใหม่สำหรับ **TrickWise** (แนะนำ Region ใกล้ประเทศไทย เช่น Singapore) และเก็บรหัสผ่าน DB ไว้ใน Password Manager
- [ ] เข้าเมนู **SQL Editor** → เปิดและรันไฟล์ [`../supabase/schema.sql`](../supabase/schema.sql) ทั้งไฟล์
  - [ ] ตรวจสอบว่าไม่มี error และมี **16 ตาราง** ใน schema `public` โดยทุกตารางเปิด **Row Level Security (RLS)**
  - [ ] ตรวจสอบเมนู **Storage** ว่ามี 2 buckets:
    - `post-images` → **Public** (`5 MB`, PNG/JPEG/WebP)
    - `expert-evidence` → **Private** (`10 MB`, PNG/JPEG/WebP/PDF)
- [ ] เปิดและรันไฟล์ [`../supabase/seed.sql`](../supabase/seed.sql) ทั้งไฟล์ (safe to re-run / idempotent)
  - [ ] ตรวจสอบข้อมูลเริ่มต้น: `site_settings` = 1 แถว, `categories` = 6, `topics` = 12 (`approved`), `niche_tags` = 10, `posts` = 8 (`is_demo = true`), `post_references` = 14
- [ ] จดค่าจาก **Project Settings → API** (สำหรับนำไปใส่ใน Vercel ขั้นตอนที่ 3 และ `.env.local`):
  - Project URL (`NEXT_PUBLIC_SUPABASE_URL`)
  - `anon` `public` key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
  - `service_role` `secret` key (`SUPABASE_SERVICE_ROLE_KEY` — ห้ามเปิดเผยสู่ browser)

---

## 2. เข้าสู่ระบบ GitHub (`gh`) และสร้าง/Push `Plangsr/trick-wise` (Public)

- [ ] ตรวจสอบเครื่องท้องถิ่นว่าไฟล์ `.env*` (ยกเว้น `.env.example`) และความลับไม่ถูก staged หรือ tracked:
  ```bash
  npm run typecheck
  npm run security:scan
  npm test
  npm run build
  ```
- [ ] ล็อกอิน GitHub CLI:
  ```bash
  gh auth login
  gh auth status
  ```
- [ ] หากยังไม่ได้สร้าง Git repository ในโฟลเดอร์โปรเจกต์ ให้เริ่มต้นและตรวจสอบรายการไฟล์ก่อน commit:
  ```bash
  git init -b main
  git status --short
  ```
  ยืนยันว่าไม่มี `.env.local`, `.vercel/`, `*.pem`, `*.key` หรือ `*.local.bat` อยู่ในรายการ
- [ ] Commit และสร้าง/Push repository สาธารณะชื่อ `Plangsr/trick-wise`:
  ```bash
  git add .
  git commit -m "Initial TrickWise release"
  gh repo create Plangsr/trick-wise --public --source=. --remote=origin --push
  ```
  *(หากมี repository `Plangsr/trick-wise` อยู่แล้ว ให้เชื่อม remote และ `git push -u origin main` แทน)*
- [ ] (ทางเลือก) สร้างสาขา `dev` หากต้องการให้ CI รันบน `dev` ด้วยตาม [`.github/workflows/discord-notify.yml`](../.github/workflows/discord-notify.yml)

---

## 3. เชื่อม Vercel (ทีม `Work on Lan`) และตั้งค่า Environment Variables

- [ ] เปิด [Vercel Dashboard](https://vercel.com/dashboard) และเลือกทีม **`Work on Lan`**
- [ ] กด **Add New → Project** → Import repository `Plangsr/trick-wise` (Framework Preset: **Next.js**)
- [ ] ตั้งค่า **Environment Variables** ให้ครบ (Production และ Preview ตามความเหมาะสม):

| ชื่อตัวแปร | ตัวอย่าง/รูปแบบค่า | หมายเหตุ |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | จาก Supabase Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `<your-supabase-anon-key>` | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your-supabase-service-role-key>` | **Secret / Server-only** ห้ามใส่ prefix `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_APP_URL` | `https://trick-wise.vercel.app` | URL จริงหลัง deploy (ไม่มี `/` ปิดท้าย) ใช้เป็นฐานสร้างลิงก์ OAuth / Email callback |
| `ADMIN_EMAILS` | `<your-admin-email>` | คั่นหลายอีเมลด้วย `,` ได้ ใช้ bootstrap สิทธิ์ `admin` เมื่อยืนยันอีเมลแล้วเท่านั้น |

- [ ] กด **Deploy** (หรือ **Redeploy** หลังจากบันทึก Environment Variables ครบแล้วเพื่อให้ค่าใหม่มีผล)
- [ ] ตรวจสอบว่าเปิด URL production แล้วโหลดหน้า `/`, `/topics`, `/experts`, `/privacy` ได้ปกติและไม่มีแถบ "โหมดสาธิต UI"

---

## 4. ตั้งค่า Supabase URL Configuration & Google OAuth

> [!IMPORTANT]
> **ทำไมต้องเปลี่ยน `Site URL` จาก `http://localhost:3000` เป็น `https://trick-wise.vercel.app` ทันที:**
> ค่าเริ่มต้นของ Supabase Auth (GoTrue) ตั้ง **Site URL** เป็น `http://localhost:3000` หากไม่เปลี่ยนเป็น `https://trick-wise.vercel.app` เมื่อผู้ใช้ล็อกอินด้วย **Google OAuth** หรือกดลิงก์ **ยืนยันอีเมล (Email Confirmation)** (รวมถึงกรณี fallback เมื่อ `redirectTo` ไม่ตรงรายการอนุญาต) Supabase GoTrue จะส่งผู้ใช้กลับไปที่ `http://localhost:3000/?code=...` ทำให้เบราว์เซอร์เกิดข้อผิดพลาด **`ERR_CONNECTION_REFUSED`** บนเครื่องผู้ใช้จริง

- [ ] ตั้งค่า **Supabase Dashboard → Authentication → URL Configuration**:
  - **Site URL** (ต้องเปลี่ยนจาก `http://localhost:3000`):
    ```text
    https://trick-wise.vercel.app
    ```
  - **Redirect URLs** (เพิ่มให้ครบทั้ง 4 รายการสำหรับ Production และ Local development):
    - `https://trick-wise.vercel.app/**`
    - `https://trick-wise.vercel.app/auth/callback`
    - `http://127.0.0.1:3000/**`
    - `http://localhost:3000/**`
- [ ] เปิด Google Cloud Console → **APIs & Services → Credentials** → สร้าง **OAuth 2.0 Client ID** (ประเภท Web application)
- [ ] เพิ่ม **Authorized redirect URI** ใน Google Cloud:
  ```text
  https://<project-ref>.supabase.co/auth/v1/callback
  ```
- [ ] คัดลอก **Client ID** และ **Client Secret** ไปวางใน **Supabase Dashboard → Authentication → Providers → Google** และกด **Enable**
- [ ] (แนะนำ) ตรวจสอบ **Confirm email** ใน Supabase Auth Settings เพื่อให้การ bootstrap `ADMIN_EMAILS` ทำงานอย่างปลอดภัย (`email_confirmed_at` ต้องไม่เป็นค่าว่างตาม [`../lib/auth.ts`](../lib/auth.ts))
- [ ] หมายเหตุการทำงานฝั่งแอป: TrickWise รองรับการรับ callback ทั้งที่ [`/auth/callback`](../app/auth/callback/route.ts) และกรณีที่ Supabase ส่งพารามิเตอร์กลับมาที่หน้าแรก `/?code=...` หรือ `/?token_hash=...&type=...` โดยระบบจะส่งต่อไปแลกเซสชัน (PKCE `code` และ OTP `token_hash`) พร้อมสร้างโปรไฟล์อัตโนมัติอย่างปลอดภัย

---

## 5. เพิ่ม `DISCORD_WEBHOOK` Secret ใน GitHub Actions

- [ ] สร้าง Webhook URL ในห้อง Discord ที่ต้องการรับแจ้งเตือน (Channel Settings → Integrations → Webhooks → New Webhook) — **ห้ามวาง URL นี้ในโค้ดหรือ commit**
- [ ] เปิด GitHub Repository `Plangsr/trick-wise` → **Settings → Secrets and variables → Actions**
- [ ] แท็บ **Secrets** → **New repository secret**:
  - Name: `DISCORD_WEBHOOK`
  - Secret: `<your-discord-webhook-url>`
- [ ] *(ไม่บังคับ)* แท็บ **Variables** → **New repository variable**:
  - Name: `NEXT_PUBLIC_APP_URL`
  - Value: `https://trick-wise.vercel.app` (ใช้ตรวจ HTTP status และใส่ลิงก์เปิดหน้าเว็บใน Discord embed)
- [ ] หมายเหตุ: หากยังไม่ตั้งค่า `DISCORD_WEBHOOK` สคริปต์ [`.github/scripts/notify-discord.mjs`](../.github/scripts/notify-discord.mjs) จะแสดงข้อความข้ามและ exit `0` เพื่อให้ CI ทำงานผ่าน cleanly
- [ ] Push คอมมิตทดสอบ (หรือสั่ง Re-run workflow) และยืนยันว่าได้รับ Discord embed สถานะ `SUCCESS`

---

## 6. การเข้าสู่ระบบ Admin ครั้งแรก & Verification Checklist

### 6.1 Bootstrap Admin & ตรวจสอบ OAuth / Email Callback
- [ ] เปิด `https://trick-wise.vercel.app/auth/login` แล้วทดสอบล็อกอินด้วย Google OAuth และ/หรือบัญชีอีเมล `<your-admin-email>` (ที่ตรงกับค่า `ADMIN_EMAILS` และยืนยันอีเมลแล้ว)
  - [ ] ยืนยันว่าหลังยืนยันตัวตน ระบบ redirect กลับมาที่ `https://trick-wise.vercel.app` (ไม่เด้งไป `http://localhost:3000/?code=...` หรือเกิด `ERR_CONNECTION_REFUSED`)
  - [ ] ยืนยันว่าทั้งลิงก์ callback แบบ `/?code=...`, `/auth/callback?code=...` และลิงก์ยืนยันอีเมลแบบ `token_hash` สามารถสร้างเซสชันและซิงก์โปรไฟล์ได้สำเร็จ
- [ ] เปิด [`/profile`](../app/profile/page.tsx) และ `/admin` ยืนยันว่าได้ตรา/สิทธิ์ **`admin`** และมีรายการ `bootstrap_admin_promotion` ในแท็บ Audit Logs

### 6.2 ตรวจสอบสิทธิ์แบบ Incognito (Unauthenticated / Guest)
- [ ] เปิดหน้าต่าง **Incognito** เข้าหน้า `/`, `/topics`, `/experts`, `/posts/<id>`, `/privacy` → โหลดได้ปกติ
- [ ] ตรวจสอบ API สาธารณะ (`/api/posts`, `/api/meta`, `/api/experts`) ว่า **ไม่มีฟิลด์ `email`** ของผู้ใช้ใดๆ
- [ ] เรียก `/api/admin/overview`, `/api/admin/settings`, `/api/admin/audit-logs` และ `/api/profile` (คำสั่งแก้ไข/ลบ) ขณะไม่ล็อกอิน → ต้องได้ HTTP `401`

### 6.3 ตรวจสอบสิทธิ์ระดับต่ำ (`user` และ `sub_admin`) และฟีเจอร์จัดการเนื้อหา
- [ ] สร้างบัญชีทดสอบสิทธิ์ `user`:
  - [ ] ลองเปิด `/api/admin/overview`, `/api/admin/settings` และยิง `DELETE /api/admin/reviews/<review-id>` → ต้องได้ HTTP `403`
  - [ ] ทดสอบโพสต์ทริกพร้อมอัปโหลดรูป (`post-images`) → ตรวจว่าไฟล์ที่ไม่ใช่รูปจริง (เช่น เปลี่ยนนามสกุล `.svg`/`.txt` เป็น `.png`) ถูกปฏิเสธด้วย magic-byte validation
  - [ ] ทดสอบแก้ไขโพสต์ของตนเองที่หน้า `/posts/<id>/edit` (`PATCH /api/posts/<id>`) → แก้ไขหัวข้อ เนื้อหา รูปภาพ แท็ก และแหล่งอ้างอิงได้สำเร็จ และยืนยันว่าบัญชีอื่นที่ไม่ใช่ผู้เขียนไม่สามารถแก้ไขโพสต์นี้ได้ (`403`)
  - [ ] ทดสอบสมัครผู้เชี่ยวชาญพร้อมแนบไฟล์เข้า `expert-evidence` → ตรวจว่าไฟล์ไม่สามารถเปิดดูแบบ public URL ได้
- [ ] ทดสอบสิทธิ์ผู้เชี่ยวชาญและการลบหมายเหตุ (`DELETE /api/expert-notes/<note-id>`):
  - [ ] ผู้เชี่ยวชาญที่ได้รับอนุมัติในหมวดนั้นสามารถเพิ่มหมายเหตุ (`POST /api/posts/<id>/expert-notes`) และลบหมายเหตุของตนเอง (`DELETE /api/expert-notes/<note-id>`) ได้ ขณะที่สมาชิกทั่วไปคนอื่นลบไม่ได้ (`403`)
- [ ] ใช้บัญชี `admin` ปรับบัญชีทดสอบอีกบัญชีเป็น **`sub_admin`** แล้วล็อกอินด้วยบัญชี `sub_admin`:
  - [ ] เปิด `/admin` → เห็นเฉพาะแท็บภาพรวม, รายงาน, หัวข้อ, โพสต์, สมาชิก (ไม่เห็นแท็บตั้งค่า/CMS, คำขอผู้เชี่ยวชาญ, หมวดหมู่/แท็ก write, และ Audit Logs)
  - [ ] ทดสอบลบรีวิวที่ผิดกติกาด้วย `DELETE /api/admin/reviews/<review-id>` (และลบหมายเหตุผู้เชี่ยวชาญที่ถูกรายงานด้วย `DELETE /api/expert-notes/<note-id>`) → ดำเนินการได้ตามสิทธิ์ `requireStaff` พร้อมบันทึก Audit Log
  - [ ] ทดสอบยิง `GET /api/admin/settings`, `GET /api/admin/audit-logs`, `GET /api/admin/experts`, `GET /api/admin/experts/<app-id>/evidence` → ต้องได้ HTTP `403`
  - [ ] ทดสอบ `PATCH /api/admin/users` ด้วย `action: "set_role"` หรือสั่งระงับบัญชี `admin`/`sub_admin` อื่น → ต้องได้ HTTP `403`
  - [ ] ยืนยันใน `GET /api/admin/overview` ว่า `counts.pendingExperts` เป็น `null`
- [ ] ใช้บัญชี `admin` เปิดไฟล์หลักฐานผู้เชี่ยวชาญ (`GET /api/admin/experts/<app-id>/evidence`):
  - [ ] ยืนยันว่าได้ Signed URL อายุ `60` วินาที และมีรายการ `view_expert_evidence` ถูกบันทึกในแท็บ Audit Logs

### 6.4 ตรวจสอบศูนย์รวมโปรไฟล์ (`/profile`), PDPA & การลบข้อมูล (Erasure Test)
- [ ] เปิดหน้า [`/privacy`](../app/privacy/page.tsx) ยืนยันว่าเนื้อหา PDPA § 23, ผู้ประมวลผลข้อมูล § 28, คำแนะนำ EXIF/GPS และ § 26 แสดงครบถ้วน
- [ ] ใช้ **บัญชีทดสอบ** (ห้ามใช้บัญชี Admin หลัก) เปิดหน้า [`/profile`](../app/profile/page.tsx) เพื่อตรวจศูนย์รวมกิจกรรมและข้อมูลส่วนตัว:
  - [ ] ทดสอบอัปโหลด/เปลี่ยน/ลบรูปโปรไฟล์ (Avatar upload ผ่าน magic-byte validation) และแก้ไข `display_name` กับ `bio` (`PATCH /api/profile`)
  - [ ] ยืนยันว่าแผงสรุปสถิติ KPI และรายการกิจกรรมของตนเองแสดงผลครบถ้วน: โพสต์ของฉัน (พร้อมลิงก์แก้ไข `/posts/<id>/edit`), รีวิวของฉัน, ความคิดเห็นของฉัน, หมายเหตุผู้เชี่ยวชาญของฉัน, หัวข้อที่เสนอ และประวัติคำขอสมัครผู้เชี่ยวชาญ
- [ ] ใช้บัญชีทดสอบอัปโหลดไฟล์หลักฐานจำลอง (ไม่ใช้ข้อมูลจริงหรือเอกสารบัตรประชาชน) แล้วกดลบบัญชีถาวรที่หน้า `/profile` (พิมพ์ `DELETE` → `DELETE /api/profile`)
  - [ ] ยืนยันว่าบัญชีถูกออกจากระบบ และล็อกอินกลับด้วยบัญชีเดิมไม่ได้
  - [ ] ยืนยันใน Supabase Dashboard → Authentication / `profiles` / Storage (`expert-evidence`) ว่าข้อมูลผู้ใช้และไฟล์หลักฐานถูกลบออกแล้ว
  - [ ] ยืนยันว่าโพสต์/ความคิดเห็นที่เคยเผยแพร่ (หากยังไม่ได้ลบก่อนลบบัญชี) ไม่แสดงอีเมลและไม่เชื่อมโยงกลับไปยังตัวตนเดิม (`author_id = NULL` / `user_id = NULL`)

### 6.5 ตรวจสอบความสะอาดก่อนส่งมอบ
- [ ] ตรวจสอบว่าไม่มีอีเมลจริงหรือ secret ตกค้างใน `git log` / `git status --short`
- [ ] ลบบัญชีทดสอบและโพสต์ทดสอบออกจากฐานข้อมูล production หลังตรวจสอบเสร็จ
