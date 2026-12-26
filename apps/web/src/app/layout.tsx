import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource-variable/alexandria/index.css";
import "./globals.css";
import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { TrainingBar } from "@/components/training-bar";

export const metadata: Metadata = {
  title: { default: "ذهب اكسبرس", template: "%s · ذهب اكسبرس" },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // رمز الحماية يتغير مع كل طلب، فلا تُحفظ الصفحات جاهزة. راجع src/proxy.ts
  await connection();
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script src="/theme.js" />
      </head>
      <body>
        <Providers>
          {process.env.TRAINING === "true" && <TrainingBar />}
          {children}
        </Providers>
      </body>
    </html>
  );
}
