import type { GuideLanguage } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

/** رأس صفحات المبرمج. مفتوحة بلا دخول، ولكل منها نسختان */
export function DeveloperFrame({
  language,
  title,
  text,
  /** الصفحة نفسها بلا لغة، مثل ‎/status */
  path = "",
  children,
}: {
  language: GuideLanguage;
  title: string;
  text: string;
  path?: "" | "/status";
  children: ReactNode;
}) {
  const other =
    language === "ar"
      ? { href: `/developers/en${path}`, label: "English" }
      : { href: `/developers${path}`, label: "العربية" };
  return (
    <div lang={language} dir={language === "ar" ? "rtl" : "ltr"} className="min-h-dvh bg-sand">
      <header className="on-blue bg-hero">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5 lg:px-7">
          <div className="flex items-center justify-between gap-4">
            <Brand onBrand className="self-center" />
            <Link
              href={other.href}
              className="grid h-11 place-items-center rounded-control border border-white/50 px-4 font-bold hover:bg-white/10"
            >
              {other.label}
            </Link>
          </div>
          <div>
            <h1 className="text-2xl leading-snug">{title}</h1>
            <p className="text-on-brand-muted">{text}</p>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
