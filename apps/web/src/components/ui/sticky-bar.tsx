"use client";

import clsx from "clsx";
import { type ReactNode, useEffect, useRef, useState } from "react";

/** أكبر حصة من ارتفاع الشاشة. بخط كبير على هاتف صغير يصير الصف ستاراً على ما يُقرأ قبل الضغط */
const MOST = 1 / 3;

/** أزرار تبقى ظاهرة مع التمرير، وترجع إلى آخر الشاشة إذا طالت */
export function StickyBar({
  stick,
  className,
  children,
}: {
  /** أين تلتصق. false في النماذج، فلوحة المفاتيح تأخذ نصف الشاشة */
  stick: string | false;
  className?: string;
  children: ReactNode;
}) {
  const [isShort, setShort] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const measure = () => setShort(bar.offsetHeight <= window.innerHeight * MOST);
    const sizes = new ResizeObserver(measure);
    sizes.observe(bar);
    window.addEventListener("resize", measure);
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <div ref={ref} className={clsx(isShort && stick, className)}>
      {children}
    </div>
  );
}
