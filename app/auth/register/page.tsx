import { Suspense } from "react";
import { AuthFormClient } from "@/app/components/AuthFormClient";

export const metadata = {
  title: "สมัครสมาชิก",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={<div className="mx-auto max-w-md px-4 py-16"><div className="h-96 animate-pulse rounded-2xl bg-surface-muted" /></div>}
    >
      <AuthFormClient mode="register" />
    </Suspense>
  );
}
