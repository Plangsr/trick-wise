"use client";

import {
  BadgeCheck,
  BookOpenCheck,
  FlaskConical,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { DEMO_POST_BADGE_LABEL, USER_ROLE_LABELS } from "@/lib/constants";
import type { UserRole } from "@/types/domain";

export function DemoPostBadge() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200">
      <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      {DEMO_POST_BADGE_LABEL}
    </span>
  );
}

export function HiddenGemBadge() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-400/70 bg-amber-100/70 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-400/40 dark:bg-amber-900/40 dark:text-amber-200">
      <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      Hidden Gem เฉพาะกลุ่ม
    </span>
  );
}

export function ResearchBadge({
  hasResearch,
  referenceCount,
}: {
  hasResearch: boolean;
  referenceCount: number;
}) {
  if (hasResearch) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-300/80 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200">
        <FlaskConical className="h-3 w-3 shrink-0" strokeWidth={1.75} />
        มีงานวิจัยอ้างอิง
      </span>
    );
  }
  if (referenceCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border-strong bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
        <BookOpenCheck className="h-3 w-3 shrink-0" strokeWidth={1.75} />
        มีแหล่งอ้างอิง ({referenceCount})
      </span>
    );
  }
  return null;
}

export function VerifiedExpertBadge({
  categoryName,
  compact = false,
}: {
  categoryName?: string | null;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-300/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
      <BadgeCheck className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      {compact
        ? "ผู้เชี่ยวชาญรับรอง"
        : categoryName
          ? `ผู้เชี่ยวชาญ • ${categoryName}`
          : "ผู้เชี่ยวชาญที่รับรองแล้ว"}
    </span>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  if (role === "admin") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-brand-border bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:text-brand-200">
        <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.75} />
        {USER_ROLE_LABELS.admin}
      </span>
    );
  }
  if (role === "sub_admin") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-300/80 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200">
        <Shield className="h-3 w-3 shrink-0" strokeWidth={1.75} />
        {USER_ROLE_LABELS.sub_admin}
      </span>
    );
  }
  return null;
}

export function StarRatingDisplay({
  value,
  size = "sm",
}: {
  value: number;
  size?: "sm" | "md";
}) {
  const iconSize = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  const rounded = Math.round(value);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)} จาก 5 ดาว`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${iconSize} ${
            star <= rounded
              ? "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
              : "text-slate-300 dark:text-slate-600"
          }`}
          strokeWidth={1.75}
        />
      ))}
    </span>
  );
}

export function StarRatingInput({
  label,
  value,
  onChange,
  idPrefix,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  idPrefix: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className="tabular-nums-mono text-xs font-semibold text-brand dark:text-brand-light">
          {value}/5
        </span>
      </div>
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= value;
          return (
            <button
              key={`${idPrefix}-${star}`}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${label} ${star} ดาว`}
              onClick={() => onChange(star)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                active
                  ? "border-amber-400/80 bg-amber-50 text-amber-500 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-400"
                  : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink"
              }`}
            >
              <Star
                className={`h-4 w-4 ${active ? "fill-amber-400" : ""}`}
                strokeWidth={1.75}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
