import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans-thai/400.css";
import "@fontsource/ibm-plex-sans-thai/500.css";
import "@fontsource/ibm-plex-sans-thai/600.css";
import "@fontsource/ibm-plex-sans-thai/700.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@/app/globals.css";
import { AppShellProvider } from "@/app/components/AppShellContext";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";

export const metadata: Metadata = {
  title: {
    default: "TrickWise — เปรียบเทียบทริกที่ใช้ได้จริง ด้วยคะแนนจากคนลองจริง",
    template: "%s | TrickWise",
  },
  description:
    "ชุมชนเปรียบเทียบเทคนิคและทริกการเรียน การทำงาน และชีวิตประจำวัน แยกคะแนนเสียงส่วนมาก Hidden Gem เฉพาะกลุ่ม และมุมมองผู้เชี่ยวชาญอย่างโปร่งใส",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col bg-canvas text-ink antialiased">
        <AppShellProvider>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </AppShellProvider>
      </body>
    </html>
  );
}
