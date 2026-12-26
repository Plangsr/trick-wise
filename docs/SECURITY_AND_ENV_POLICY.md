# TrickWise — Security & Environment Policy

> [!IMPORTANT]
> กฎบังคับสูงสุดสำหรับ TrickWise: ใช้ **ENV-Only** (ห้ามฝังคีย์หรืออีเมลจริงในโค้ด), บังคับ **Server-Side RBAC** แบบ fail-closed, ปฏิบัติตาม **PDPA** (ไม่เปิดเผยอีเมลผู้ใช้), ตรวจสอบ URL และ **magic bytes** ของรูปภาพฝั่งเซิร์ฟเวอร์ และผ่าน Verification Gate ก่อน push ทุกครั้ง

> เอกสารนี้อ้างอิงเฉพาะไฟล์และตัวแปรสภาพแวดล้อมที่มีอยู่จริงหรืออยู่ในสัญญา CI/CD ปัจจุบัน เส้นทาง API, ตารางฐานข้อมูล และตัวแปร runtime อื่นๆ จะถูกเพิ่มเมื่อโค้ดส่วนนั้นถูกสร้างและตรวจสอบจริงแล้ว (`[MEASURED]`)

## 1. Role-Based Access Control (RBAC Matrix)

การตรวจสอบสิทธิ์ทุกคำสั่งที่อ่านข้อมูลส่วนตัว แก้ไขข้อมูล ตรวจสอบหลักฐาน หรือดูแลระบบ ต้องทำฝั่งเซิร์ฟเวอร์แบบ fail-closed และห้ามเชื่อค่า `role` หรือ `userId` ที่ส่งมาจากฝั่ง client

| ความสามารถ / การเข้าถึง | `user` | `sub_admin` | `admin` |
| :--- | :---: | :---: | :---: |
| ดูเนื้อหาสาธารณะ และรูปใน `post-images` | ✅ | ✅ | ✅ |
| จัดการเนื้อหา/โปรไฟล์ของตนเอง (ตามเจ้าของข้อมูล) | ✅ | ✅ | ✅ |
| ส่งไฟล์หลักฐานเข้า `expert-evidence` ของตนเอง | ✅ | ✅ | ✅ |
| ดู `expert-evidence` ของตนเอง | ✅ | ✅ | ✅ |
| ตรวจพิจารณา/ดูแลเนื้อหา และตรวจ `expert-evidence` ตามขอบเขตผู้ตรวจ | ❌ | ✅ | ✅ |
| จัดการสิทธิ์/บทบาท (`sub_admin` / `admin`) และตั้งค่าระดับระบบ | ❌ | ❌ | ✅ |
| ดูอีเมลของผู้ใช้อื่นผ่าน Public API หรือ UI สาธารณะ | ❌ | ❌ | ❌ (จำกัดเฉพาะงานระบบฝั่งเซิร์ฟเวอร์ตามจำเป็น) |

## 2. Storage Buckets & Upload Validation

| Bucket | Visibility | วัตถุประสงค์ | กฎการเข้าถึงและตรวจสอบ |
| :--- | :--- | :--- | :--- |
| `post-images` | **Public** | รูปภาพประกอบโพสต์ที่ตั้งใจเผยแพร่สาธารณะ | ห้ามเก็บ PII หรือหลักฐานยืนยันตัวตน; ตรวจชนิดไฟล์จริงด้วย magic bytes ก่อนบันทึก |
| `expert-evidence` | **Private** | เอกสาร/รูปหลักฐานยืนยันความเชี่ยวชาญของผู้ใช้ | ปิด public access โดยสิ้นเชิง; อนุญาตเข้าถึงเฉพาะเจ้าของและผู้ตรวจที่ผ่าน server-side RBAC เท่านั้น |

ข้อกำหนดการตรวจสอบไฟล์อัปโหลด:
- **Magic-Byte Validation**: ตรวจสอบ binary signature (magic bytes) ของไฟล์รูปภาพจริงฝั่งเซิร์ฟเวอร์ ไม่เชื่อเฉพาะนามสกุลไฟล์หรือ `Content-Type` header จาก client
- จำกัดนามสกุล/MIME type และขนาดไฟล์ตาม allowlist และสร้างชื่อไฟล์ใหม่ฝั่งเซิร์ฟเวอร์เพื่อป้องกัน path traversal และการเขียนทับไฟล์

## 3. PDPA, URL Safety & Integrity Rules

- **Zero Email Exposure**: ห้ามส่งคืน แสดงผล หรือบันทึกอีเมลผู้ใช้ลงใน Public API responses, client state, application logs, Discord embeds หรือเอกสาร Markdown ให้ใช้ชื่อแสดงผลหรือรหัสอ้างอิงภายในแทน
- **Zero Reference Boost**: ห้ามมีกลไกปั่นหรือเพิ่มคะแนนความน่าเชื่อถือ/อันดับจากการอ้างอิงซ้ำหรือลิงก์อ้างอิงโดยไม่ผ่านการตรวจสอบตามกติกา (no reference-boost manipulation)
- **URL Validation (Anti-SSRF & Safe Links)**:
  - Outbound webhook และลิงก์ระบบต้องตรวจสอบด้วย `new URL(...)`, บังคับ scheme ที่อนุญาต, ปฏิเสธ `javascript:` / `data:` / embedded credentials (`user:pass@`) และตรวจ hostname allowlist
  - ตัวอย่างที่บังคับใช้จริง: `validateWebhookUrl()` ใน [`.github/scripts/notify-discord.mjs`](../.github/scripts/notify-discord.mjs) อนุญาตเฉพาะ `https:` (port มาตรฐาน 443), host ในชุด `discord.com`, `discordapp.com`, `ptb.discord.com`, `canary.discord.com` และ path ที่ขึ้นต้นด้วย `/api/webhooks/`

## 4. Environment Variables & CI/CD Secrets

| ชื่อตัวแปร | ขอบเขต | ประเภท | กฎการใช้งาน |
| :--- | :--- | :--- | :--- |
| `DISCORD_WEBHOOK` | GitHub Actions Secret (`${{ secrets.DISCORD_WEBHOOK }}`) | **CI-only secret** | อ่านเฉพาะใน [`.github/scripts/notify-discord.mjs`](../.github/scripts/notify-discord.mjs) ผ่าน `process.env.DISCORD_WEBHOOK`; ห้ามฝังค่าจริงหรือ fallback ในโค้ด/log; หากไม่ได้ตั้งค่าสคริปต์จะ log แจ้งและ exit `0` เพื่อให้ CI รอบแรกผ่านอย่างปลอดภัย |
| `ADMIN_EMAILS` | Server-side environment | **Bootstrap-only env** | ใช้เฉพาะการ bootstrap สิทธิ์ผู้ดูแลระบบเริ่มต้นฝั่งเซิร์ฟเวอร์ ห้าม expose ผ่าน prefix `NEXT_PUBLIC_*`, ห้าม log ค่า, และห้าม hardcode อีเมลจริงใน repository |
| `NEXT_PUBLIC_APP_URL` | GitHub Actions Variable (`vars.NEXT_PUBLIC_APP_URL`, optional) | Non-secret config | ใช้สำหรับตรวจ HTTP status แบบ informational และสร้างลิงก์ใน Discord embed ใน [`.github/workflows/discord-notify.yml`](../.github/workflows/discord-notify.yml); ห้ามใส่ token หรือ credentials ลงใน URL |

กฎทั่วไปสำหรับ Environment Variables:
- อ่านค่าลับจาก `process.env.*`, `.env.local` (ห้าม commit) หรือ CI secrets เท่านั้น
- ห้ามเขียน fallback secret literal (`|| "..."`) และห้ามพิมพ์ค่า `DISCORD_WEBHOOK` หรือ path token ของ webhook ลงใน stdout/stderr

## 5. CI/CD Discord Notifier Controls

การทำงานใน [`.github/workflows/discord-notify.yml`](../.github/workflows/discord-notify.yml) และ [`.github/scripts/notify-discord.mjs`](../.github/scripts/notify-discord.mjs):
- ทำงานเมื่อ `push` เข้าสาขา `main` และ `dev` ด้วยสิทธิ์ต่ำสุด (`permissions: contents: read`) และ `timeout-minutes: 15`
- ส่งค่าบริบท GitHub (`github.event.head_commit.*`, `vars.NEXT_PUBLIC_APP_URL`, `secrets.DISCORD_WEBHOOK`) ผ่าน `env:` เท่านั้น เพื่อป้องกัน shell/command injection
- จำกัดเวลารอคำขอ HTTPS ที่ `10000 ms`, drain response body ทุกครั้ง, และ retry สูงสุด **1 ครั้ง** เมื่อพบ HTTP `429` (อิง `Retry-After` สูงสุดไม่เกิน `5000 ms`) หรือ `5xx`
- ตัดความยาวข้อความ Discord embed อย่างปลอดภัยโดยไม่ทำลาย UTF-16 surrogate pair (`title ≤ 256`, `description ≤ 4000`, `commitMsg ≤ 400`, `field name ≤ 256`, `field value ≤ 1000`, `footer ≤ 2048`) และแทนที่ code fence (` ``` `) / backtick เพื่อกัน markdown injection

## 6. Verification Gate

รันคำสั่งต่อไปนี้และยืนยันผล `[MEASURED]` ก่อน push ขึ้น `main` หรือ `dev`:

```bash
npm run typecheck
npm run security:scan
npm test
npm run build
git status --short
```

ตรวจให้แน่ใจว่าไม่มีไฟล์ `.env*` ที่มีค่าลับหรือ credential อื่นใดติดอยู่ใน staging area
