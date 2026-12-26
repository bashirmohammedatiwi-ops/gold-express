import clsx from "clsx";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

/** رأس أزرق فيه الجواب، وتحته ما يفعله، وفي الأسفل زر واحد. على الحاسوب عمود بعرض الهاتف */
export function TrackFrame({
  eyebrow,
  title,
  below,
  footer,
  isFooterPinned = false,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  below?: ReactNode;
  footer?: ReactNode;
  /** يبقى ظاهراً مع التمرير. ليس مع النماذج، فلوحة المفاتيح تأخذ نصف الشاشة */
  isFooterPinned?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-sand text-base">
      <header className="on-blue bg-hero">
        <div className="mx-auto flex max-w-md flex-col gap-3 px-5 pt-5 pb-6">
          <Brand onBrand className="h-7" />
          <div className="flex flex-col gap-1">
            {eyebrow && <p className="text-on-brand-muted">{eyebrow}</p>}
            <h1 className="text-3xl leading-snug text-balance">{title}</h1>
            {below}
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-4.5 py-4.5 [&_button]:whitespace-normal">
        {children}
      </main>
      {footer && (
        <footer
          className={clsx("border-t border-line bg-panel", isFooterPinned && "sticky bottom-0")}
        >
          <div className="mx-auto max-w-md px-4.5 py-3.5">{footer}</div>
        </footer>
      )}
    </div>
  );
}
