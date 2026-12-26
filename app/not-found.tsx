import Link from "next/link";
import { ArrowLeft, Compass, Layers } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center justify-center px-4 py-20 text-center sm:px-6">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-border bg-brand-soft text-brand dark:text-brand-light">
        <Compass className="h-7 w-7" strokeWidth={1.75} />
      </div>
      <p className="tabular-nums-mono text-xs font-medium uppercase tracking-widest text-brand dark:text-brand-light">
        404 — ไม่พบหน้านี้
      </p>
      <h1 className="mt-2 text-2xl font-bold text-ink sm:text-3xl">
        หน้าที่คุณกำลังค้นหาไม่มีอยู่หรือถูกย้ายแล้ว
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-secondary">
        ลิงก์อาจไม่ถูกต้อง หรือโพสต์ทริกนี้อาจถูกลบหรือซ่อนชั่วคราวโดยผู้ดูแลระบบ
        คุณสามารถกลับไปสำรวจอันดับทริกทั้งหมดหรือเลือกดูตามหัวข้อได้ทันที
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="tw-btn-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          กลับหน้าสำรวจและอันดับ
        </Link>
        <Link href="/topics" className="tw-btn-secondary">
          <Layers className="h-4 w-4" strokeWidth={1.75} />
          ดูหัวข้อทั้งหมด
        </Link>
      </div>
    </div>
  );
}
