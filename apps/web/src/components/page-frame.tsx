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
      <header className="workspace-head edge flex flex-col gap-4 bg-hero on-blue px-4 pt-4.5 lg:px-6.5">
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3 max-sm:gap-x-2">
          {/*
            الاسم وما تحته يأخذ ما يكفي سطره أولاً، ثم يتسع البحث بما بقي. فالرأس بارتفاع واحد في كل شاشة.
            وعلى الهاتف: الاسم وأيقونتان في سطر، ثم الفعل والبحث في سطر. ومع زر الرجوع يضيق السطر، فينزل ما تحت
            الاسم إلى سطر بعرض الشاشة
          */}
          <div
            className={clsx(
              "flex min-w-0 grow items-center gap-3 sm:me-auto sm:max-w-max sm:grow-99 sm:basis-72",
              back ? "max-sm:contents" : "max-sm:basis-[calc(100%-7rem)]",
            )}
          >
            {back && (
              <Link
                href={back.href}
                aria-label={back.label}
                className="grid size-11 shrink-0 place-items-center rounded-control bg-white/12 hover:bg-white/20"
              >
                <ArrowRight aria-hidden className="size-5" />
              </Link>
            )}
            <div className={clsx("min-w-0", back && "max-sm:contents")}>
              <h1
                className={clsx(
                  "text-2xl leading-snug max-sm:text-xl",
                  back && "min-w-0 max-sm:flex-1",
                )}
              >
                {title}
              </h1>
              <div
                className={clsx(
                  "flex flex-wrap items-center gap-x-4 text-on-brand-muted",
                  back && "max-sm:order-1 max-sm:-mt-1.5 max-sm:w-full",
                )}
              >
                {description && <p>{description}</p>}
                {/* الشرح ووقت التحديث ينزلان معاً، فلا يبقى الوقت وحده في سطر */}
                <div className="flex items-center gap-x-4">{tools}</div>
              </div>
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 max-sm:order-2">{actions}</div>
          )}
          {end}
        </div>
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
