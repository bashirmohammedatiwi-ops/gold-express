import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

export interface Figure {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href?: string;
  /** رقم يحتاج انتباهاً */
  isAlert?: boolean;
}

/** ما يتسع في سطر على الهاتف: ثلاثة أرقام، ومعها مبلغ طويل واحد. الأكثر منها يصير سطرين */
const IN_ONE_ROW = 3;
const LONG_FIGURE = 6;
const DIGITS_IN_ONE_ROW = 14;
/** ما فوق مئة مليون يصغر على الهاتف ليبقى في سطره */
const LONG_VALUE = 10;
const isLong = (value: ReactNode, most: number): boolean =>
  typeof value === "string" && value.length > most;

/** الرقم الذي يقود الشاشة، وبجانبه ما يساعد على فهمه */
export function Headline({
  value,
  label,
  figures = [],
}: {
  value: ReactNode;
  label: ReactNode;
  figures?: Figure[];
}) {
  const digits = figures.map(({ value: one }) => (typeof one === "string" ? one.length : 0));
  const isTall =
    figures.length > IN_ONE_ROW ||
    (figures.length === IN_ONE_ROW && digits.reduce((a, b) => a + b, 0) > DIGITS_IN_ONE_ROW);
  // مبلغ طويل بجانب أرقام قصيرة يأخذ مكانه منها
  const isUneven = !isTall && digits.some((count) => count > LONG_FIGURE);
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      {/* تُقرأ جملة واحدة: «13 قضية مفتوحة»، وتأخذ سطراً لا سطرين فوق العمل */}
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span
          className={clsx(
            "figure text-5xl leading-tight lg:text-6xl",
            isLong(value, LONG_VALUE) && "max-sm:text-4xl",
          )}
        >
          {value}
        </span>
        <span className="text-lg font-semibold">{label}</span>
      </p>
      {figures.length > 0 && (
        <ul
          className={clsx(
            "flex max-sm:w-full",
            isTall && "max-sm:grid max-sm:grid-cols-2 max-sm:gap-y-3",
          )}
        >
          {figures.map((figure) => (
            <li
              key={figure.label}
              className={clsx(
                "border-white/25 px-4 sm:border-s sm:px-5",
                isUneven ? "max-sm:flex-auto" : "max-sm:flex-1",
                isTall
                  ? "max-sm:odd:ps-0 max-sm:even:border-s"
                  : "max-sm:first:ps-0 max-sm:not-first:border-s",
              )}
            >
              {figure.href ? (
                <Link href={figure.href} className="block hover:underline">
                  <FigureText {...figure} />
                </Link>
              ) : (
                <FigureText {...figure} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const FigureText = ({ label, value, note, isAlert }: Figure) => (
  <>
    <span className="block text-xs text-on-brand-muted">{label}</span>
    <span
      className={clsx(
        "figure block text-xl sm:text-2xl",
        // «اليوم 10:43 ص» في نصف عرض الهاتف
        isLong(value, LONG_VALUE) && "max-sm:text-base",
        isAlert && "text-gold",
      )}
    >
      {value}
    </span>
    {note && <span className="block text-xs text-on-brand-muted max-sm:hidden">{note}</span>}
  </>
);
