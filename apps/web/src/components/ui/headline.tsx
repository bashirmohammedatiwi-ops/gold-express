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

/** ما يتسع في سطر على الهاتف. الأكثر منه يصير سطرين أو ثلاثة */
const IN_ONE_ROW = 3;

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
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <p>
        <span className="figure block text-5xl leading-tight lg:text-6xl">{value}</span>
        <span className="text-lg font-semibold">{label}</span>
      </p>
      {figures.length > 0 && (
        <ul
          className={clsx(
            "flex max-sm:w-full",
            figures.length > IN_ONE_ROW && "max-sm:grid max-sm:grid-cols-2 max-sm:gap-y-3",
          )}
        >
          {figures.map((figure) => (
            <li
              key={figure.label}
              className="border-white/25 px-4 max-sm:flex-1 max-sm:first:ps-0 sm:border-s sm:px-5 max-sm:not-first:border-s"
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
    <span className={clsx("figure block text-xl sm:text-2xl", isAlert && "text-gold")}>
      {value}
    </span>
    {note && <span className="block text-xs text-on-brand-muted max-sm:hidden">{note}</span>}
  </>
);
