"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

const ARROW =
  "grid size-11 shrink-0 place-items-center rounded-control hover:bg-white/10 disabled:cursor-default disabled:opacity-35";

/** شريط يُسحب بالإصبع أو بالأسهم. لا نحرّك الصفحة كلها لإظهار القسم المفتوح */
export function SectionStrip({
  label,
  active,
  children,
  className,
}: {
  label: string;
  active: string | undefined;
  children: ReactNode;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  const overflows = edges.before || edges.after;

  useEffect(() => {
    const box = track.current;
    const row = box?.firstElementChild;
    const strip = box?.parentElement;
    if (!box || !row || !strip) return;
    const update = () => {
      // نقارن بعرض الشريط كله، حتى لا يبقى السهمان لأنهما أخذَا مكاناً
      const overflow = row.clientWidth > strip.clientWidth + 1;
      const before = overflow && box.scrollLeft < -1;
      const after = overflow && box.scrollWidth - box.clientWidth + box.scrollLeft > 1;
      setEdges((old) => (old.before === before && old.after === after ? old : { before, after }));
    };
    const resize = new ResizeObserver(() => {
      const link = row.querySelector("li[data-active], a[aria-current]");
      if (link && active) {
        const rect = link.getBoundingClientRect();
        const frame = box.getBoundingClientRect();
        if (rect.left < frame.left || rect.right > frame.right) {
          box.scrollLeft += rect.left - frame.left + (rect.width - frame.width) / 2;
        }
      }
      update();
    });
    resize.observe(box);
    resize.observe(row);
    box.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      box.removeEventListener("scroll", update);
    };
  }, [active]);

  const move = (direction: number) => {
    const box = track.current;
    if (box) box.scrollBy({ left: direction * box.clientWidth * 0.8 });
  };
  return (
    <nav aria-label={label} className={clsx("flex min-w-0 items-center", className)}>
      {overflows && (
        <button
          type="button"
          className={ARROW}
          disabled={!edges.before}
          onClick={() => move(1)}
          aria-label={`السابق من ${label}`}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      )}
      <div
        ref={track}
        className="relative min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      >
        <ul className="flex w-max items-center gap-1 p-1.5">{children}</ul>
      </div>
      {overflows && (
        <button
          type="button"
          className={ARROW}
          disabled={!edges.after}
          onClick={() => move(-1)}
          aria-label={`التالي من ${label}`}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
      )}
    </nav>
  );
}
