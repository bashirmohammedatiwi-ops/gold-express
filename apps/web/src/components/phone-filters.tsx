"use client";

import clsx from "clsx";
import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { formatNumber } from "@/lib/format";
import { Button } from "./ui";

/** فلاتر ظاهرة كلها على الحاسوب. على الهاتف خلف زر يقول كم اختير منها، فتبدأ القائمة من أول الشاشة */
export function PhoneFilters({
  chosen,
  children,
}: {
  /** قيم الفلاتر التي في الداخل. الفارغ منها لم يُختر */
  chosen: (string | boolean | undefined)[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const count = chosen.filter(Boolean).length;
  return (
    <>
      <Button
        variant="secondary"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="sm:hidden"
      >
        <SlidersHorizontal aria-hidden className="size-4.5" />
        تصفية
        {count > 0 && <b className="tabular-nums">{formatNumber(count)}</b>}
      </Button>
      <div
        id={id}
        className={clsx(
          "max-sm:flex max-sm:w-full max-sm:flex-wrap max-sm:gap-2.5 sm:contents",
          !open && "max-sm:hidden!",
        )}
      >
        {children}
      </div>
    </>
  );
}
