"use client";

import Link from "next/link";
import { Compass, ShieldCheck } from "lucide-react";
import { useAppShell } from "@/app/components/AppShellContext";

export function SiteFooter() {
  const { settings } = useAppShell();

  return (
    <footer className="mt-16 border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="max-w-md space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white dark:bg-brand-light dark:text-slate-950">
                <Compass className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="text-base font-bold text-ink">{settings.site_name}</span>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {settings.site_tagline}
            </p>
            <p className="inline-flex items-start gap-1.5 text-xs text-ink-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
              <span>
                ความโปร่งใสในการจัดอันดับ: การแนบงานวิจัยหรือแหล่งอ้างอิงไม่เพิ่มคะแนนรีวิวอัตโนมัติ
                และไม่มีการเปิดเผยอีเมลสมาชิกในพื้นที่สาธารณะ (ตามหลัก PDPA)
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-ink-secondary">
            <Link href="/" className="transition-colors hover:text-ink">
              สำรวจ &amp; อันดับ
            </Link>
            <Link href="/topics" className="transition-colors hover:text-ink">
              หัวข้อเปรียบเทียบ
            </Link>
            <Link href="/experts" className="transition-colors hover:text-ink">
              ผู้เชี่ยวชาญรับรอง
            </Link>
            <Link href="/submit" className="transition-colors hover:text-ink">
              แชร์ทริก
            </Link>
            <Link href="/profile" className="transition-colors hover:text-ink">
              โปรไฟล์ &amp; PDPA
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-ink">
              ความเป็นส่วนตัว
            </Link>
          </div>
        </div>

        <div className="mt-8 border-t border-border pt-5 text-xs text-ink-muted">
          TrickWise — ชุมชนเปรียบเทียบเทคนิคและทริกที่ใช้ได้จริง แยกคะแนนเสียงส่วนมาก Hidden Gem และผู้เชี่ยวชาญ
        </div>
      </div>
    </footer>
  );
}
