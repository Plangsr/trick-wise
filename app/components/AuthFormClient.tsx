"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Info,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
} from "lucide-react";
import { useAppShell } from "@/app/components/AppShellContext";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { sanitizeSafeRedirectPath } from "@/lib/url-safety";

interface AuthFormClientProps {
  mode: "login" | "register";
}

function mapAuthCallbackError(err: string | null): string | null {
  if (!err) return null;
  if (err === "oauth_cancelled") {
    return "คุณยกเลิกการเข้าสู่ระบบด้วย Google";
  }
  if (err === "oauth_failed") {
    return "การเข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาตรวจสอบการตั้งค่า URL Configuration ใน Supabase หรือทดลองใหม่";
  }
  if (err === "auth_failed") {
    return "ยืนยันเซสชันไม่สำเร็จ (ลิงก์อาจหมดอายุหรือเปิดคนละเบราว์เซอร์) กรุณาลองเข้าสู่ระบบอีกครั้ง";
  }
  if (err === "missing_code") {
    return "ไม่พบรหัสยืนยันการเข้าสู่ระบบ กรุณาลองใหม่อีกครั้ง";
  }
  if (err === "unconfigured") {
    return "ระบบยืนยันตัวตนยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแลระบบ";
  }
  if (err === "session_expired") {
    return "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง";
  }
  return "ไม่สามารถยืนยันตัวตนได้ กรุณาลองใหม่อีกครั้ง";
}

function persistOAuthNextCookie(safeNext: string): void {
  document.cookie = `tw_oauth_next=${encodeURIComponent(safeNext)}; path=/; max-age=600; SameSite=Lax`;
}

export function AuthFormClient({ mode }: AuthFormClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { demoMode, refreshUser } = useAppShell();
  const safeNext = sanitizeSafeRedirectPath(searchParams.get("next"), "/");

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedPdpa, setAcceptedPdpa] = useState(false);
  const [pdpaError, setPdpaError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [resendingConfirm, setResendingConfirm] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    mapAuthCallbackError(searchParams.get("error")),
  );
  const [success, setSuccess] = useState<string | null>(null);

  const isRegister = mode === "register";

  useEffect(() => {
    const mapped = mapAuthCallbackError(searchParams.get("error"));
    if (mapped) {
      setError(mapped);
    }
  }, [searchParams]);

  const handleResendConfirmation = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("กรุณากรอกอีเมลที่ต้องการส่งลิงก์ยืนยันอีกครั้ง");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "ยังไม่สามารถส่งอีเมลยืนยันได้ในโหมดสาธิต UI กรุณาตั้งค่าตัวแปรสภาพแวดล้อม Supabase (.env.local) ก่อนใช้งาน",
      );
      return;
    }

    setResendingConfirm(true);
    setSuccess(null);
    try {
      persistOAuthNextCookie(safeNext);
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: trimmedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (resendError) {
        setError(resendError.message || "ไม่สามารถส่งอีเมลยืนยันได้ในขณะนี้ กรุณารอสักครู่แล้วลองใหม่");
        return;
      }
      setError(null);
      setNeedsEmailConfirm(false);
      setSuccess(
        "ส่งอีเมลยืนยันอีกครั้งเรียบร้อยแล้ว กรุณาเปิดลิงก์ในกล่องจดหมายของคุณ (รวมถึงโฟลเดอร์จดหมายขยะ)",
      );
    } catch {
      setError("เกิดข้อผิดพลาดในการส่งอีเมลยืนยันอีกครั้ง");
    } finally {
      setResendingConfirm(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setPdpaError(null);
    setSuccess(null);
    setNeedsEmailConfirm(false);

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "ยังไม่สามารถเข้าสู่ระบบได้ในโหมดสาธิต UI กรุณาตั้งค่าตัวแปรสภาพแวดล้อม Supabase (.env.local) ก่อนใช้งานระบบสมาชิก",
      );
      return;
    }

    if (isRegister) {
      if (displayName.trim().length < 2) {
        setError("กรุณาระบุชื่อแสดงผลอย่างน้อย 2 ตัวอักษร");
        return;
      }
      if (password.length < 8) {
        setError("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
        return;
      }
      if (!acceptedPdpa) {
        const msg = "กรุณายอมรับประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA) ก่อนสมัครสมาชิก";
        setPdpaError(msg);
        setError(msg);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        persistOAuthNextCookie(safeNext);
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: displayName.trim(),
              full_name: displayName.trim(),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpError) {
          setError(signUpError.message || "ไม่สามารถสมัครสมาชิกได้");
          setSubmitting(false);
          return;
        }
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setError(
            "อีเมลนี้มีบัญชีอยู่ในระบบแล้ว กรุณาเข้าสู่ระบบด้วยอีเมลหรือ Google แทน",
          );
          setSubmitting(false);
          return;
        }
        if (data.session) {
          await refreshUser();
          router.push(safeNext);
          router.refresh();
          return;
        }
        setSuccess(
          "สมัครสมาชิกเรียบร้อยแล้ว กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชีของคุณก่อนเข้าสู่ระบบ",
        );
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          const lowerMsg = (signInError.message ?? "").toLowerCase();
          if (lowerMsg.includes("email not confirmed")) {
            setNeedsEmailConfirm(true);
            setError(
              "อีเมลนี้ยังไม่ได้ยืนยัน กรุณาเปิดลิงก์ยืนยันในกล่องจดหมายของคุณ (รวมถึงโฟลเดอร์จดหมายขยะ) หรือกดส่งอีเมลยืนยันอีกครั้งด้านล่าง",
            );
          } else {
            setError("อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง");
          }
          setSubmitting(false);
          return;
        }
        await refreshUser();
        router.push(safeNext);
        router.refresh();
        return;
      }
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อระบบยืนยันตัวตน");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setPdpaError(null);
    setSuccess(null);
    setNeedsEmailConfirm(false);

    if (isRegister && !acceptedPdpa) {
      setPdpaError("กรุณายอมรับประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA) ก่อนสมัครสมาชิกด้วย Google");
      return;
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError("ยังไม่สามารถเชื่อมต่อ Google OAuth ได้ในโหมดสาธิต UI เนื่องจากยังไม่ได้ตั้งค่า Supabase");
      return;
    }

    setOauthLoading(true);
    try {
      persistOAuthNextCookie(safeNext);
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (oauthError) {
        const msg = oauthError.message?.toLowerCase() ?? "";
        if (msg.includes("not enabled") || msg.includes("unsupported provider")) {
          setError(
            "Google OAuth ยังไม่ได้เปิดใช้งานใน Supabase Auth — กรุณาเปิดใช้ Provider 'Google' ใน Supabase Dashboard หรือเข้าสู่ระบบด้วยอีเมลและรหัสผ่านก่อนครับ",
          );
        } else {
          setError(oauthError.message || "ไม่สามารถเริ่มการเข้าสู่ระบบด้วย Google ได้");
        }
        setOauthLoading(false);
      }
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อ Google OAuth");
      setOauthLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
      <div className="tw-card p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white dark:bg-brand-light dark:text-slate-950">
            <Compass className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">
            {isRegister ? "สร้างบัญชีสมาชิก TrickWise" : "เข้าสู่ระบบ TrickWise"}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {isRegister
              ? "แชร์ทริก รีวิวจากประสบการณ์จริง และช่วยคัดกรองวิธีที่ดีที่สุด"
              : "กลับมารีวิวทริก บันทึกข้อแนะนำ และจัดการโปรไฟล์ของคุณ"}
          </p>
        </div>

        {demoMode && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              ขณะนี้อยู่ในโหมดสาธิต UI (ยังไม่ได้เชื่อมต่อ Supabase Auth) ระบบจะเปิดใช้งานเมื่อกำหนดค่าไฟล์สภาพแวดล้อม Supabase (.env.local) แล้ว
            </span>
          </div>
        )}

        {isRegister && (
          <div className="mb-4 rounded-xl border border-border bg-surface-muted/70 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-ink-secondary">
              <input
                type="checkbox"
                checked={acceptedPdpa}
                onChange={(e) => {
                  setAcceptedPdpa(e.target.checked);
                  if (e.target.checked) {
                    setPdpaError(null);
                    setError((prev) =>
                      prev && prev.includes("PDPA") ? null : prev,
                    );
                  }
                }}
                aria-invalid={Boolean(pdpaError)}
                className="mt-0.5 h-4 w-4 rounded border-border-strong text-brand focus:ring-brand"
              />
              <span>
                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand dark:text-brand-light" strokeWidth={1.75} />
                  คุ้มครองข้อมูลส่วนบุคคล (PDPA):
                </span>{" "}
                ฉันรับทราบและยอมรับ{" "}
                <Link
                  href="/privacy"
                  className="font-semibold text-brand underline underline-offset-2 hover:text-brand-hover dark:text-brand-light"
                >
                  ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA)
                </Link>{" "}
                โดย TrickWise จะไม่แสดงอีเมลในพื้นที่สาธารณะ และใช้เฉพาะเพื่อการยืนยันตัวตน
                (ใช้ได้ทั้งการสมัครด้วย Google และอีเมล)
              </span>
            </label>
            {pdpaError && (
              <p
                role="alert"
                className="mt-2 flex items-start gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{pdpaError}</span>
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={oauthLoading || submitting || resendingConfirm}
          className="tw-btn-secondary w-full py-2.5 font-semibold"
        >
          {oauthLoading ? "กำลังพาไปหน้า Google..." : "Continue with Google"}
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
          <span className="h-px flex-1 bg-border" />
          <span>หรือใช้อีเมล</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-4">
          {isRegister && (
            <div>
              <label htmlFor="auth-display-name" className="tw-label">
                ชื่อแสดงผล (สาธารณะ)
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  strokeWidth={1.75}
                />
                <input
                  id="auth-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ชื่อที่จะแสดงบนโพสต์และรีวิว"
                  className="tw-input pl-10"
                  maxLength={80}
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="tw-label">
              อีเมล
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="tw-input pl-10"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="tw-label">
              รหัสผ่าน
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
              />
              <input
                id="auth-password"
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? "อย่างน้อย 8 ตัวอักษร" : "••••••••"}
                className="tw-input pl-10"
                minLength={isRegister ? 8 : undefined}
                required
              />
            </div>
          </div>

          {error && (
            <div className="space-y-2.5 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
              {needsEmailConfirm && (
                <button
                  type="button"
                  disabled={resendingConfirm || submitting}
                  onClick={() => void handleResendConfirmation()}
                  className="tw-btn-secondary w-full py-2 text-xs font-semibold"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${resendingConfirm ? "animate-spin" : ""}`}
                    strokeWidth={1.75}
                  />
                  {resendingConfirm ? "กำลังส่งอีเมลยืนยัน..." : "ส่งอีเมลยืนยันอีกครั้ง"}
                </button>
              )}
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{success}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || oauthLoading || resendingConfirm}
            className="tw-btn-primary w-full py-2.5"
          >
            {submitting
              ? "กำลังดำเนินการ..."
              : isRegister
                ? "สมัครสมาชิก"
                : "เข้าสู่ระบบ"}
          </button>
        </form>

        {!isRegister && (
          <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-muted">
            การใช้งานอยู่ภายใต้{" "}
            <Link
              href="/privacy"
              className="font-medium text-brand underline underline-offset-2 hover:text-brand-hover dark:text-brand-light"
            >
              ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA)
            </Link>
          </p>
        )}

        <p className="mt-5 text-center text-xs text-ink-secondary">
          {isRegister ? (
            <>
              มีบัญชีอยู่แล้วใช่ไหม?{" "}
              <Link
                href={`/auth/login${safeNext !== "/" ? `?next=${encodeURIComponent(safeNext)}` : ""}`}
                className="font-semibold text-brand hover:underline dark:text-brand-light"
              >
                เข้าสู่ระบบ
              </Link>
            </>
          ) : (
            <>
              ยังไม่มีบัญชีสมาชิก?{" "}
              <Link
                href={`/auth/register${safeNext !== "/" ? `?next=${encodeURIComponent(safeNext)}` : ""}`}
                className="font-semibold text-brand hover:underline dark:text-brand-light"
              >
                สมัครสมาชิกฟรี
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
