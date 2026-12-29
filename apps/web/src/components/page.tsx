import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DownloadButton, type DownloadProps } from "@/features/downloads/download-button";
import { ShipmentSearch } from "@/features/shipments/shipment-search";
import { PageTools } from "./page-tools";
import { SectionTabs } from "./section-tabs";

/** شاشة كاملة: الرأس الأزرق وفيه اسمها وأفعالها والتنزيل والبحث، ثم محتواها */
export function Page({
  title,
  description,
  back,
  actions,
  header,
  download,
  search = true,
  narrow = false,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  /** ما تحت الاسم: الرقم الذي يقود الشاشة، أو فلاترها */
  header?: ReactNode;
  /** كل شاشة فيها بيانات تُنزَّل. شاشات الإدخال والمسح بلا ملف */
  download?: DownloadProps;
  search?: boolean;
  /** شاشة عمل واحد: عمود واحد */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-full">
      {/* من يفتح خمس شاشات في خمسة ألسنة يعرفها من أسمائها */}
      <title>{typeof title === "string" ? `${title} · ذهب اكسبرس` : "ذهب اكسبرس"}</title>
      <header className="edge flex flex-col gap-4 bg-hero on-blue px-4 pt-4.5 lg:px-6.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {/* البحث يضيق أولاً، ثم ينزل تحت الاسم. والاسم لا يُكسر في عمود ضيق */}
          <div className="flex min-w-0 flex-1 items-center gap-3 sm:basis-72">
            {back && (
              <Link
                href={back.href}
                aria-label={back.label}
                className="grid size-11.5 shrink-0 place-items-center rounded-control bg-white/12 hover:bg-white/20"
              >
                <ArrowRight aria-hidden className="size-5" />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl leading-snug">{title}</h1>
              <div className="flex flex-wrap items-center gap-x-4 text-on-brand-muted">
                {description && <p>{description}</p>}
                <PageTools />
              </div>
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 max-sm:order-last max-sm:w-full">
              {actions}
            </div>
          )}
          {download && (
            // زر باسم طويل ينزل على الهاتف تحت اسم الشاشة
            <div className={download.label ? "max-sm:order-last max-sm:w-full" : ""}>
              <DownloadButton {...download} />
            </div>
          )}
          {search && <ShipmentSearch />}
        </div>
        <SectionTabs />
        {header}
      </header>
      <div
        className={clsx("flex flex-col gap-4.5 px-4 pt-4 pb-6 lg:px-6.5", narrow && "max-w-4xl")}
      >
        {children}
      </div>
    </div>
  );
}
