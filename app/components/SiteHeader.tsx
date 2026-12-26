"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Compass,
  Info,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PlusSquare,
  ShieldCheck,
  Sun,
  User,
  X,
} from "lucide-react";
import { useAppShell } from "@/app/components/AppShellContext";
import { SafeImage } from "@/app/components/SafeImage";
import { USER_ROLE_LABELS } from "@/lib/constants";

const NAV_ITEMS = [
  { href: "/", label: "สำรวจ & อันดับ" },
  { href: "/topics", label: "หัวข้อ" },
  { href: "/experts", label: "ผู้เชี่ยวชาญ" },
  { href: "/submit", label: "แชร์ทริก" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, demoMode, settings, user, authLoaded, signOut } = useAppShell();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    setMobileOpen(false);
    await signOut();
    router.push("/");
    router.refresh();
  };

  const staffLabel = user?.role === "admin" ? "Admin Console" : "Sub-Admin";

  return (
    <div className="w-full">
      {settings.announcement_enabled && settings.announcement_text.trim().length > 0 && (
        <div className="border-b border-brand-border bg-brand-soft px-4 py-2 text-center text-xs font-medium text-brand-900 dark:text-brand-100">
          <div className="mx-auto flex max-w-6xl items-center justify-center gap-2">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-brand dark:text-brand-light" strokeWidth={1.75} />
            <span className="line-clamp-2">{settings.announcement_text}</span>
          </div>
        </div>
      )}

      {demoMode && (
        <div className="border-b border-amber-300/80 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-200">
          <div className="mx-auto flex max-w-6xl items-center justify-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              โหมดสาธิต UI — แสดงข้อมูลตัวอย่างเนื่องจากยังไม่ได้เชื่อมต่อฐานข้อมูล Supabase
            </span>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl focus-visible:outline-offset-4"
            aria-label="TrickWise หน้าหลัก"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-sm dark:bg-brand-light dark:text-slate-950">
              <Compass className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <span className="text-lg font-bold tracking-tight text-ink">
              Trick<span className="text-brand dark:text-brand-light">Wise</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="เมนูหลัก">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              const isSubmit = item.href === "/submit";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand-soft text-brand-800 dark:text-brand-200"
                      : isSubmit
                        ? "text-brand hover:bg-brand-soft dark:text-brand-light"
                        : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {isSubmit && <PlusSquare className="h-4 w-4 shrink-0" strokeWidth={1.75} />}
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              title={theme === "dark" ? "โหมดสว่าง" : "โหมดมืด"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface-muted hover:text-ink"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>

            {!authLoaded ? (
              <div
                className="hidden h-9 w-28 animate-pulse rounded-xl bg-surface-muted lg:block"
                aria-hidden="true"
              />
            ) : user ? (
              <div className="relative hidden lg:block" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-muted"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-semibold text-brand-800 dark:text-brand-200">
                    {user.avatarUrl ? (
                      <SafeImage
                        src={user.avatarUrl}
                        alt={user.displayName}
                        className="h-full w-full object-cover"
                        fallbackClassName="flex h-full w-full items-center justify-center text-brand-800 dark:text-brand-200"
                        fallbackContent={(user.displayName || "U").slice(0, 1).toUpperCase()}
                      />
                    ) : (
                      (user.displayName || "U").slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="max-w-[120px] truncate">{user.displayName}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 rounded-2xl border border-border bg-surface-elevated p-1.5 shadow-card-hover"
                  >
                    <div className="border-b border-border px-3 py-2">
                      <p className="truncate text-sm font-semibold text-ink">{user.displayName}</p>
                      <p className="text-xs text-ink-muted">{USER_ROLE_LABELS[user.role]}</p>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <Link
                        href="/profile"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        <User className="h-4 w-4" strokeWidth={1.75} />
                        โปรไฟล์ของฉัน
                      </Link>
                      {user.role !== "user" && (
                        <Link
                          href="/admin"
                          role="menuitem"
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-brand-800 transition-colors hover:bg-brand-soft dark:text-brand-200"
                        >
                          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                          {staffLabel}
                        </Link>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-rose-700 transition-colors hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                      >
                        <LogOut className="h-4 w-4" strokeWidth={1.75} />
                        ออกจากระบบ
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  href="/auth/login"
                  className="tw-btn-secondary h-9 px-3.5 py-0 text-sm"
                >
                  เข้าสู่ระบบ
                </Link>
                <Link
                  href="/auth/register"
                  className="tw-btn-primary h-9 px-3.5 py-0 text-sm"
                >
                  สมัครสมาชิก
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "ปิดเมนู" : "เปิดเมนู"}
              aria-expanded={mobileOpen}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <Menu className="h-5 w-5" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-border bg-surface px-4 pb-5 pt-3 lg:hidden">
            <nav className="flex flex-col gap-1" aria-label="เมนูมือถือ">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-brand-soft text-brand-800 dark:text-brand-200"
                        : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <div className="my-2 border-t border-border" />

              {!authLoaded ? (
                <div
                  className="h-10 animate-pulse rounded-xl bg-surface-muted"
                  aria-hidden="true"
                />
              ) : user ? (
                <>
                  <div className="flex items-center gap-3 px-3.5 py-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-bold text-brand-800 dark:text-brand-200">
                      {user.avatarUrl ? (
                        <SafeImage
                          src={user.avatarUrl}
                          alt={user.displayName}
                          className="h-full w-full object-cover"
                          fallbackClassName="flex h-full w-full items-center justify-center text-brand-800 dark:text-brand-200"
                          fallbackContent={(user.displayName || "U").slice(0, 1).toUpperCase()}
                        />
                      ) : (
                        (user.displayName || "U").slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{user.displayName}</p>
                      <p className="truncate text-xs text-ink-muted">{USER_ROLE_LABELS[user.role]}</p>
                    </div>
                  </div>
                  <Link
                    href="/profile"
                    className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  >
                    <User className="h-4 w-4" strokeWidth={1.75} />
                    โปรไฟล์ของฉัน
                  </Link>
                  {user.role !== "user" && (
                    <Link
                      href="/admin"
                      className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium text-brand-800 hover:bg-brand-soft dark:text-brand-200"
                    >
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                      {staffLabel}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                  >
                    <LogOut className="h-4 w-4" strokeWidth={1.75} />
                    ออกจากระบบ
                  </button>
                </>
              ) : (
                <div className="flex flex-col gap-2 pt-1">
                  <Link href="/auth/login" className="tw-btn-primary w-full">
                    เข้าสู่ระบบ
                  </Link>
                  <Link href="/auth/register" className="tw-btn-secondary w-full">
                    สมัครสมาชิก
                  </Link>
                </div>
              )}
            </nav>
          </div>
        )}
      </header>
    </div>
  );
}
