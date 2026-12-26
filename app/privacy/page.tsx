import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Database,
  Globe,
  ImageOff,
  Scale,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

export const metadata: Metadata = {
  title: "ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA)",
  description:
    "รายละเอียดการเก็บรวบรวม ใช้ เปิดเผย และคุ้มครองข้อมูลส่วนบุคคลของชุมชน TrickWise ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) มาตรา 23",
};

export default function PrivacyNoticePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <div className="space-y-3 border-b border-border pb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          กลับหน้าสำรวจและอันดับ
        </Link>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-800 dark:text-brand-200">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            PDPA § 23 Notice
          </span>
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1 text-xs text-ink-muted">
            พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562
          </span>
        </div>

        <h1 className="text-2xl font-bold leading-snug text-ink sm:text-3xl">
          ประกาศคุ้มครองข้อมูลส่วนบุคคล (Privacy Notice)
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          TrickWise ให้ความสำคัญกับความเป็นส่วนตัวของสมาชิก เอกสารนี้อธิบายประเภทข้อมูลที่ระบบจัดเก็บ
          วัตถุประสงค์ ฐานกฎหมาย ผู้ประมวลผลข้อมูลภายนอก ระยะเวลาการจัดเก็บ
          และสิทธิของคุณตามมาตรา 23 แห่ง พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        </p>
      </div>

      {/* Section 1: Data Controller & Contact */}
      <section className="tw-card space-y-3 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <UserCheck className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          1. ผู้ควบคุมข้อมูลส่วนบุคคลและช่องทางติดต่อ
        </h2>
        <p className="text-sm leading-relaxed text-ink-secondary">
          ข้อมูลส่วนบุคคลของคุณอยู่ภายใต้การดูแลของคณะผู้ดูแลแพลตฟอร์ม{" "}
          <strong className="font-semibold text-ink">TrickWise</strong>{" "}
          เพื่อหลีกเลี่ยงการเปิดเผยข้อมูลติดต่อส่วนบุคคลในพื้นที่สาธารณะ
          สมาชิกสามารถส่งคำขอใช้สิทธิ หรือแจ้งข้อร้องเรียนด้านข้อมูลส่วนบุคคลผ่านบัญชีผู้ดูแลระบบภายในแพลตฟอร์ม
          (เช่น ปุ่ม <strong className="font-medium text-ink">&ldquo;รายงาน&rdquo;</strong>{" "}
          บนเนื้อหาที่เกี่ยวข้อง หรือดำเนินการจัดการข้อมูลและลบบัญชีด้วยตนเองที่หน้า{" "}
          <Link
            href="/profile"
            className="font-semibold text-brand hover:underline dark:text-brand-light"
          >
            โปรไฟล์ &amp; PDPA
          </Link>
          )
        </p>
      </section>

      {/* Section 2: Collected Data */}
      <section className="tw-card space-y-4 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Database className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          2. ข้อมูลส่วนบุคคลที่เก็บรวบรวม
        </h2>
        <ul className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
          <li className="rounded-xl border border-border bg-surface-muted/45 p-3.5">
            <p className="font-semibold text-ink">ข้อมูลบัญชีและการยืนยันตัวตน (ไม่เผยแพร่สาธารณะ)</p>
            <p className="mt-1 text-xs leading-relaxed">
              อีเมลและตัวตนการเข้าสู่ระบบ (รวมถึงข้อมูลพื้นฐานที่ได้รับจาก Google OAuth เมื่อผู้ใช้เลือกเข้าสู่ระบบด้วย Google)
              ใช้เพื่อยืนยันตัวตนเท่านั้น TrickWise ไม่แสดงอีเมลของคุณในหน้าสาธารณะหรือ API สาธารณะ
            </p>
          </li>
          <li className="rounded-xl border border-border bg-surface-muted/45 p-3.5">
            <p className="font-semibold text-ink">ข้อมูลโปรไฟล์และเนื้อหาสาธารณะ</p>
            <p className="mt-1 text-xs leading-relaxed">
              ชื่อแสดงผล (Display Name) รูปโปรไฟล์ ข้อความแนะนำตัว บทบาท/ตราผู้เชี่ยวชาญ โพสต์ทริก
              รูปภาพประกอบในพื้นที่จัดเก็บสาธารณะ (<code className="font-mono text-[11px]">post-images</code>)
              แหล่งอ้างอิง คะแนนรีวิว และความคิดเห็นที่สมาชิกเผยแพร่เอง
            </p>
          </li>
          <li className="rounded-xl border border-border bg-surface-muted/45 p-3.5">
            <p className="font-semibold text-ink">เอกสารหลักฐานผู้เชี่ยวชาญแบบ Private</p>
            <p className="mt-1 text-xs leading-relaxed">
              ประวัติย่อ ลิงก์ผลงาน และไฟล์เอกสารหลักฐานที่อัปโหลดเพื่อขอรับรองผู้เชี่ยวชาญ
              ถูกจัดเก็บในพื้นที่ส่วนตัว (<code className="font-mono text-[11px]">expert-evidence</code>)
              และเข้าถึงได้เฉพาะผู้ดูแลระบบหลัก (Admin) ผ่านลิงก์ชั่วคราวอายุ 60 วินาทีพร้อมบันทึก Audit Log
            </p>
          </li>
          <li className="rounded-xl border border-border bg-surface-muted/45 p-3.5">
            <p className="font-semibold text-ink">พื้นที่จัดเก็บในเบราว์เซอร์และคุกกี้ที่จำเป็น</p>
            <p className="mt-1 text-xs leading-relaxed">
              ระบบใช้ <code className="font-mono text-[11px]">localStorage</code> เฉพาะคีย์{" "}
              <code className="font-mono text-[11px]">trickwise-theme</code> เพื่อจดจำโหมดสว่างหรือโหมดมืด
              และใช้คุกกี้การยืนยันตัวตน (Auth Cookies) เท่าที่จำเป็นต่อการรักษาเซสชันเข้าสู่ระบบเท่านั้น
              ไม่มีการใช้คุกกี้โฆษณาหรือติดตามพฤติกรรมข้ามเว็บไซต์
            </p>
          </li>
        </ul>
      </section>

      {/* Section 3: Purposes & Legal Basis */}
      <section className="tw-card space-y-3 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Scale className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          3. วัตถุประสงค์และฐานกฎหมายในการประมวลผล
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-border text-ink-muted">
                <th className="py-2 pr-4 font-semibold">วัตถุประสงค์</th>
                <th className="py-2 font-semibold">ฐานกฎหมาย (PDPA)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-ink-secondary">
              <tr>
                <td className="py-3 pr-4">สร้างบัญชีสมาชิก ยืนยันตัวตน โพสต์ทริก ให้คะแนนรีวิว และแสดงความคิดเห็น</td>
                <td className="py-3 font-medium text-ink">ฐานสัญญา (Contract)</td>
              </tr>
              <tr>
                <td className="py-3 pr-4">พิจารณาคำขอรับรองคุณวุฒิผู้เชี่ยวชาญและตรวจสอบไฟล์หลักฐานส่วนตัว</td>
                <td className="py-3 font-medium text-ink">ฐานความยินยอมโดยชัดแจ้ง (Consent)</td>
              </tr>
              <tr>
                <td className="py-3 pr-4">ดูแลความปลอดภัย ป้องกันสแปม/การละเมิด และการคำนวณอันดับอย่างโปร่งใส</td>
                <td className="py-3 font-medium text-ink">ฐานประโยชน์โดยชอบด้วยกฎหมาย (Legitimate Interest)</td>
              </tr>
              <tr>
                <td className="py-3 pr-4">เก็บบันทึกการดำเนินการของผู้ดูแลระบบ (Audit Log โดยไม่เก็บอีเมล/รหัสผ่าน)</td>
                <td className="py-3 font-medium text-ink">ฐานหน้าที่ตามกฎหมาย / ความปลอดภัยระบบ</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Third-Party Processors & Cross-Border Transfers */}
      <section className="tw-card space-y-3 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Globe className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          4. ผู้ประมวลผลข้อมูลภายนอกและการโอนข้อมูลข้ามแดน (PDPA § 28)
        </h2>
        <p className="text-sm leading-relaxed text-ink-secondary">
          เพื่อให้บริการแพลตฟอร์มได้อย่างเสถียรและปลอดภัย TrickWise ใช้บริการผู้ประมวลผลข้อมูลภายนอกดังต่อไปนี้
          ซึ่งอาจจัดเก็บหรือประมวลผลข้อมูลบนเซิร์ฟเวอร์ในต่างประเทศภายใต้มาตรการรักษาความมั่นคงปลอดภัยที่เหมาะสมตามมาตรา 28 แห่ง PDPA
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface-muted/45 p-3.5 text-xs">
            <p className="font-bold text-ink">Supabase</p>
            <p className="mt-1 leading-relaxed text-ink-secondary">
              ระบบฐานข้อมูล PostgreSQL, ระบบยืนยันตัวตนสมาชิก และพื้นที่จัดเก็บไฟล์{" "}
              <code className="font-mono text-[11px]">post-images</code> /{" "}
              <code className="font-mono text-[11px]">expert-evidence</code>
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-muted/45 p-3.5 text-xs">
            <p className="font-bold text-ink">Google OAuth</p>
            <p className="mt-1 leading-relaxed text-ink-secondary">
              ให้บริการยืนยันตัวตนแบบทางเลือก เฉพาะเมื่อผู้ใช้กดเข้าสู่ระบบหรือสมัครสมาชิกผ่าน Google
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-muted/45 p-3.5 text-xs">
            <p className="font-bold text-ink">Vercel</p>
            <p className="mt-1 leading-relaxed text-ink-secondary">
              โฮสติ้งเว็บแอปพลิเคชัน การประมวลผล API ฝั่งเซิร์ฟเวอร์ และการส่งมอบเนื้อหาอย่างปลอดภัย
            </p>
          </div>
        </div>
      </section>

      {/* Section 5: Retention Period */}
      <section className="tw-card space-y-3 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Clock className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          5. ระยะเวลาการจัดเก็บข้อมูล
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-secondary">
          <li>
            ข้อมูลบัญชี โปรไฟล์ รีวิว และคำขอผู้เชี่ยวชาญจะถูกจัดเก็บตราบเท่าที่บัญชีหรือคำขอยังคงใช้งานอยู่
          </li>
          <li>
            เมื่อผู้ใช้ลบบัญชีถาวรในหน้าโปรไฟล์ ข้อมูลโปรไฟล์ รีวิว หมายเหตุผู้เชี่ยวชาญ คำขอรับรอง
            และไฟล์หลักฐานใน <code className="font-mono text-xs">expert-evidence</code> จะถูกลบออกทันที
          </li>
          <li>
            โพสต์สาธารณะ รูปภาพใน <code className="font-mono text-xs">post-images</code>{" "}
            และความคิดเห็นที่ผู้ใช้เผยแพร่ไว้จะคงอยู่แบบไม่ระบุตัวตนในชื่อ{" "}
            <strong className="font-medium text-ink">&ldquo;สมาชิกที่ลบบัญชีแล้ว&rdquo;</strong>{" "}
            เว้นแต่ผู้ใช้จะลบโพสต์หรือความคิดเห็นเหล่านั้นด้วยตนเองก่อนลบบัญชี
          </li>
          <li>
            ไฟล์เอกสารหลักฐานผู้เชี่ยวชาญสามารถลบได้ทุกเมื่อผ่านการลบคำขอในหน้า{" "}
            <Link
              href="/experts"
              className="font-semibold text-brand hover:underline dark:text-brand-light"
            >
              ผู้เชี่ยวชาญรับรอง
            </Link>
          </li>
        </ul>
      </section>

      {/* Section 6: Data Subject Rights */}
      <section className="tw-card space-y-3 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <ShieldCheck className="h-5 w-5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
          6. สิทธิของเจ้าของข้อมูลส่วนบุคคล
        </h2>
        <p className="text-sm leading-relaxed text-ink-secondary">
          คุณมีสิทธิตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 ดังต่อไปนี้:
        </p>
        <div className="grid gap-2.5 text-xs text-ink-secondary sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
            <strong className="text-ink">สิทธิเข้าถึงและแก้ไขข้อมูล:</strong>{" "}
            ตรวจสอบและแก้ไขชื่อแสดงผลหรือข้อความแนะนำตัวได้ทันทีที่หน้าโปรไฟล์
          </div>
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
            <strong className="text-ink">สิทธิขอลบหรือทำลายข้อมูล:</strong>{" "}
            ลบโพสต์ ความคิดเห็น รีวิว คำขอรับรองผู้เชี่ยวชาญ หรือลบบัญชีถาวรได้ด้วยตนเอง
          </div>
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
            <strong className="text-ink">สิทธิถอนความยินยอม / คัดค้าน / ระงับการใช้:</strong>{" "}
            ถอนคำขอรับรองผู้เชี่ยวชาญพร้อมลบไฟล์หลักฐาน หรือแจ้งผู้ดูแลระบบผ่านช่องทางรายงานในระบบ
          </div>
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
            <strong className="text-ink">สิทธิยื่นเรื่องร้องเรียน:</strong>{" "}
            หากเห็นว่ามีการละเมิด PDPA สามารถยื่นเรื่องร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส. / PDPC)
          </div>
        </div>
      </section>

      {/* Section 7: EXIF/GPS & PDPA § 26 Redaction Reminder */}
      <section className="rounded-2xl border border-amber-300/80 bg-amber-50/75 p-6 dark:border-amber-500/40 dark:bg-amber-950/35">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
            strokeWidth={1.75}
          />
          <div className="space-y-3 text-sm text-amber-950 dark:text-amber-100">
            <h2 className="font-bold">
              7. คำแนะนำเรื่องข้อมูลเมตา (EXIF/GPS) และข้อมูลอ่อนไหว (PDPA § 26)
            </h2>
            <div className="space-y-2 text-xs leading-relaxed text-amber-950/90 dark:text-amber-100/90">
              <p className="flex items-start gap-2">
                <ImageOff className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>
                  <strong className="font-semibold">ลบข้อมูลเมตา EXIF/GPS ก่อนอัปโหลด:</strong>{" "}
                  รูปภาพจากโทรศัพท์หรือกล้องอาจฝังพิกัดสถานที่ (GPS) รุ่นอุปกรณ์ และวันเวลาถ่าย
                  โปรดล้างข้อมูลเมตาดังกล่าวออกก่อนอัปโหลดขึ้นโพสต์สาธารณะหรือระบบรับรองเสมอ
                </span>
              </p>
              <p>
                <strong className="font-semibold">ห้ามอัปโหลดข้อมูลอ่อนไหวตาม PDPA มาตรา 26:</strong>{" "}
                ห้ามแนบหรือส่งสำเนาบัตรประจำตัวประชาชน เลขประจำตัวประชาชน 13 หลัก ศาสนา กรุ๊ปเลือด
                ข้อมูลสุขภาพ ข้อมูลชีวภาพ หรือข้อมูลประวัติอาชญากรรม
                หากเอกสารหลักฐานคุณวุฒิจำเป็นต้องมีข้อมูลส่วนบุคคลอื่นปะปนอยู่
                กรุณาปกปิด/ขีดฆ่า (redact) ข้อมูลที่ไม่เกี่ยวข้องออกทั้งหมดก่อนอัปโหลดทุกครั้ง
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-muted">
        <span>ปรับปรุงล่าสุด: ประกาศสำหรับผู้ใช้งานชุมชน TrickWise</span>
        <div className="flex flex-wrap gap-3">
          <Link href="/profile" className="font-semibold text-brand hover:underline dark:text-brand-light">
            ไปหน้าโปรไฟล์ &amp; PDPA
          </Link>
          <Link href="/experts" className="font-semibold text-brand hover:underline dark:text-brand-light">
            ไปหน้าผู้เชี่ยวชาญรับรอง
          </Link>
        </div>
      </div>
    </div>
  );
}
