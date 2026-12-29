import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { StickyBar } from "@/components/ui";
import { useStep } from "./use-tracking";

const COLUMN = "mx-auto w-full max-w-md px-4";

/** الصفحة كلها زرقاء: الجواب أعلاها، ووصل الشحنة تحته، وأفعاله في الأسفل. على الحاسوب الجواب والأفعال بجانب الوصل */
export function TrackFrame({
  shopName,
  title,
  below,
  footer,
  isFooterPinned = false,
  children,
}: {
  shopName?: string;
  title: string;
  below?: ReactNode;
  footer?: ReactNode;
  /** يبقى ظاهراً مع التمرير. ليس مع النماذج، فلوحة المفاتيح تأخذ نصف الشاشة */
  isFooterPinned?: boolean;
  children?: ReactNode;
}) {
  const split = isFooterPinned && !!footer;
  return (
    <div className="min-h-dvh bg-hero text-base">
      <div
        className={clsx(
          "mx-auto flex min-h-dvh flex-col",
          split &&
            "lg:grid lg:max-w-5xl lg:grid-cols-2 lg:grid-rows-[auto_auto] lg:content-center lg:gap-x-6 lg:py-10",
        )}
      >
        <header className={clsx(COLUMN, "on-blue pt-4", split && "lg:self-end")}>
          <div className="flex items-center justify-between gap-4 border-b border-white/20 pb-3.5">
            <Brand onBrand className="h-7 shrink-0" />
            {shopName && (
              <span className="truncate text-sm text-on-brand-muted" title={shopName}>
                {shopName}
              </span>
            )}
          </div>
          {split && <DeliveryRoute />}
          <h1 className="mt-4 text-[2.0625rem] leading-snug text-balance wrap-anywhere lg:text-4xl">
            {title}
          </h1>
          <div className="text-lg text-on-brand-muted">{below}</div>
        </header>
        <main
          className={clsx(
            COLUMN,
            "flex min-w-0 flex-1 flex-col gap-3.5 py-4.5 [&_button]:whitespace-normal",
            split && "lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center",
          )}
        >
          {children}
        </main>
        {footer && (
          <StickyBar
            stick={isFooterPinned && "sticky bottom-0 lg:static"}
            className="on-blue min-w-0 bg-hero"
          >
            <footer
              className={clsx(
                COLUMN,
                "flex flex-col gap-2.5 border-t border-white/15 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:px-3 [&_button]:whitespace-normal",
                split && "lg:mt-4 lg:border-0",
              )}
            >
              {footer}
            </footer>
          </StickyBar>
        )}
      </div>
    </div>
  );
}

/** خط الطريق بين المتجر والوجهة، لا يزاحم الجواب في الهاتف. */
function DeliveryRoute() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 76"
      fill="none"
      className="mt-6 hidden w-full text-gold lg:block"
    >
      <path
        d="M374 30H279C251 30 261 59 229 59H174C129 59 166 16 119 16H35"
        stroke="currentColor"
        strokeDasharray="4 7"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M375 13l16 8v18l-16 8-16-8V21z" className="fill-hero" />
        <path d="M359 21l16 8 16-8m-16 8v18m-8-30 16 8v6" />
      </g>
      <path d="M24 38S9 24 9 16a15 15 0 1 1 30 0c0 8-15 22-15 22Z" fill="currentColor" />
      <circle cx="24" cy="16" r="6" className="fill-hero" />
    </svg>
  );
}

/** ما يُكتب ويُقرأ طويلاً: ورقة بيضاء تحت رأس صغير فيه الرجوع */
export function TrackPaper({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { home } = useStep();
  return (
    <div className="min-h-dvh bg-page text-base">
      <header className="on-blue edge bg-hero pt-4">
        <div className={clsx(COLUMN, "flex items-center gap-3")}>
          <button
            type="button"
            aria-label="ارجع إلى شحنتك"
            onClick={home}
            className="grid size-11.5 shrink-0 place-items-center rounded-control bg-white/12 hover:bg-white/20"
          >
            <ArrowRight aria-hidden className="size-6" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">{title}</h1>
            <p className="text-sm text-on-brand-muted">{description}</p>
          </div>
        </div>
      </header>
      <main className={clsx(COLUMN, "flex flex-col gap-4 py-4 [&_button]:whitespace-normal")}>
        {children}
      </main>
    </div>
  );
}

/** لا شيء مطلوب منه: علامة كبيرة وجملتان */
export function Center({
  mark,
  title,
  children,
}: {
  mark: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center gap-3 px-1.5 pt-6 pb-2 text-center">
      {mark}
      <h2 className="text-2xl text-white">{title}</h2>
      <p className="max-w-[32ch] text-on-brand-muted">{children}</p>
    </section>
  );
}
