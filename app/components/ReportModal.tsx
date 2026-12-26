"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Flag, X } from "lucide-react";
import { apiFetch } from "@/app/components/api";
import { REPORT_REASONS, REPORT_TARGET_TYPE_LABELS } from "@/lib/constants";
import type { ReportTargetType } from "@/types/domain";

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
}

export function ReportModal({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel,
}: ReportModalProps) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await apiFetch("/api/reports", {
      method: "POST",
      body: JSON.stringify({
        target_type: targetType,
        target_id: targetId,
        reason,
        details: details.trim(),
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "ไม่สามารถส่งรายงานได้ กรุณาตรวจสอบว่าเข้าสู่ระบบแล้ว");
      return;
    }

    setSubmitted(true);
    setDetails("");
  };

  const handleClose = () => {
    setSubmitted(false);
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-card-hover">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
              <Flag className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 id="report-modal-title" className="text-base font-bold text-ink">
                รายงาน{REPORT_TARGET_TYPE_LABELS[targetType]}
              </h2>
              {targetLabel && (
                <p className="line-clamp-1 text-xs text-ink-muted">{targetLabel}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {submitted ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300/80 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="font-semibold">ส่งรายงานเรียบร้อยแล้ว</p>
                <p className="mt-1 text-xs opacity-90">
                  ทีมผู้ดูแลระบบจะตรวจสอบรายการนี้ตามนโยบายชุมชนโดยเร็ว
                </p>
              </div>
            </div>
            <button type="button" onClick={handleClose} className="tw-btn-primary w-full">
              ปิดหน้าต่าง
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="report-reason" className="tw-label">
                เหตุผลที่รายงาน
              </label>
              <select
                id="report-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="tw-input"
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-details" className="tw-label">
                รายละเอียดเพิ่มเติม (ไม่บังคับ)
              </label>
              <textarea
                id="report-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                maxLength={1500}
                placeholder="ระบุจุดที่พบปัญหาหรือข้อมูลช่วยตรวจสอบ"
                className="tw-input resize-y"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button type="button" onClick={handleClose} className="tw-btn-secondary">
                ยกเลิก
              </button>
              <button type="submit" disabled={submitting} className="tw-btn-danger">
                {submitting ? "กำลังส่ง..." : "ส่งรายงาน"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
