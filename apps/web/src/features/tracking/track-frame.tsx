import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { StickyBar } from "@/components/ui";
import { useStep } from "./use-tracking";

const COLUMN = "mx-auto w-full max-w-md px-4";

/** الصفحة كلها زرقاء: الجواب أعلاها، ووصل الشحنة تحته، وأفعاله في الأسفل. على الحاسوب عمود بعرض الهاتف */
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
  return (
    <div className="flex min-h-dvh flex-col bg-hero text-base">
      <header className={clsx(COLUMN, "on-blue pt-4")}>
        <div className="flex items-center justify-between gap-4 pb-3.5">
          <Brand onBrand className="h-7 shrink-0" />
          {shopName && <span className="truncate text-sm text-on-brand-muted">{shopName}</span>}
        </div>
        <h1 className="text-[2.0625rem] leading-snug text-balance">{title}</h1>
        <div className="text-lg text-on-brand-muted">{below}</div>
      </header>
      <main
        className={clsx(COLUMN, "flex flex-1 flex-col gap-3.5 py-4.5 [&_button]:whitespace-normal")}
      >
        {children}
      </main>
      {footer && (
        <StickyBar stick={isFooterPinned && "sticky bottom-0"} className="on-blue bg-hero">
          <footer
            className={clsx(
              COLUMN,
              "flex flex-col gap-2.5 pt-2.5 pb-4 [&_button]:px-3 [&_button]:whitespace-normal",
            )}
          >
            {footer}
          </footer>
        </StickyBar>
      )}
    </div>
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
