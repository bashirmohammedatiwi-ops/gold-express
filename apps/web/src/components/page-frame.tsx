import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export interface FrameProps {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string } | undefined;
  actions?: ReactNode;
  /** ما تحت الاسم: الرقم الذي يقود الشاشة، أو فلاترها */
  header?: ReactNode;
  /** شاشة عمل واحد: عمود واحد */
  narrow?: boolean;
  children: ReactNode;
}

/** الرأس الأزرق ثم المحتوى. شكل واحد للوحة الموظفين وبوابة التاجر، ولكل منهما أدواته */
export function PageFrame({
  title,
  description,
  back,
  actions,
  header,
  narrow = false,
  children,
  tools,
  end,
}: FrameProps & {
  /** بجانب الوصف */
  tools: ReactNode;
  /** آخر سطر الاسم: التنزيل والبحث */
  end?: ReactNode;
}) {
  return (
    <div className="min-h-full">
      {/* من يفتح خمس شاشات في خمسة ألسنة يعرفها من أسمائها */}
      <title>{typeof title === "string" ? `${title} · ذهب اكسبرس` : "ذهب اكسبرس"}</title>
      <header className="workspace-head relative z-20 flex flex-col gap-4 bg-hero on-blue px-4 py-4 lg:px-6">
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
              <h1 className="text-xl leading-snug sm:text-2xl">{title}</h1>
              <div className="flex flex-wrap items-center gap-x-4 text-on-brand-muted">
                {description && <p>{description}</p>}
                {tools}
              </div>
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 max-sm:order-last max-sm:w-full">
              {actions}
            </div>
          )}
          {end}
        </div>
        {header}
      </header>
      <div className={clsx("flex flex-col gap-4 px-4 pt-4 pb-6 lg:px-6", narrow && "max-w-4xl")}>
        {children}
      </div>
    </div>
  );
}
