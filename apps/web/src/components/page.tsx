import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DownloadButton, type DownloadProps } from "@/features/downloads/download-button";
import { ShipmentSearch } from "@/features/shipments/shipment-search";

/** أول بطاقة تدخل تحت الرأس: دائماً على الهاتف، وعلى الحاسوب في شاشات العمل */
const LAP = {
  phone: {
    head: "max-lg:has-[+div>:is(.card,.lap):first-child]:pb-[calc(var(--spacing-lap)+1rem)]",
    body: "max-lg:has-[>:is(.card,.lap):first-child]:-mt-lap max-lg:has-[>:is(.card,.lap):first-child]:pt-0",
  },
  always: {
    head: "has-[+div>:is(.card,.lap):first-child]:pb-[calc(var(--spacing-lap)+1.25rem)]",
    body: "has-[>:is(.card,.lap):first-child]:-mt-lap has-[>:is(.card,.lap):first-child]:pt-0",
  },
};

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
  work = false,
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
  /** قائمة وبجانبها العمل المفتوح منها */
  work?: boolean;
  children: ReactNode;
}) {
  const isWork = narrow || work;
  const lap = isWork ? LAP.always : LAP.phone;
  return (
    <div className={"min-h-full max-lg:bg-sand"}>
      <header className={clsx("flex flex-col gap-5 bg-hero on-blue px-4 py-4.5 lg:px-7", lap.head)}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {/* البحث يضيق أولاً، ثم ينزل تحت الاسم. والاسم لا يُكسر في عمود ضيق */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:basis-72">
            {back && (
              <Link
                href={back.href}
                aria-label={back.label}
                className="-ms-2 grid size-11 shrink-0 place-items-center rounded-control hover:bg-white/10"
              >
                <ArrowRight aria-hidden className="size-5" />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl leading-snug">{title}</h1>
              {description && <p className="mt-1 text-on-brand-muted">{description}</p>}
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
        {header}
      </header>
      <div
        className={clsx(
          "relative flex flex-col gap-5 px-4 py-5 lg:px-7",
          narrow && "max-w-4xl",
          lap.body,
        )}
      >
        {children}
      </div>
    </div>
  );
}
