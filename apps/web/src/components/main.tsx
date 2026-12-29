"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";
import { useSaveShortcut } from "@/lib/shortcuts";

const MAIN = "main";

/** أول ما يصله Tab: من يعمل بلوحة المفاتيح لا يمر بالقائمة كلها في كل شاشة */
export const SkipLink = () => (
  <a
    href={`#${MAIN}`}
    className="fixed start-3 top-3 z-50 rounded-control bg-gold px-4 py-2.5 font-bold text-on-gold not-focus:sr-only"
  >
    إلى محتوى الشاشة
  </a>
);

/** شاشة جديدة يبدأ التركيز من أولها، إلا إذا وضعته هي في حقلها الأول */
export function Main({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);
  useSaveShortcut();
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (!main.current?.contains(document.activeElement)) {
      main.current?.focus({ preventScroll: true });
    }
  }, [pathname]);
  return (
    <main
      ref={main}
      id={MAIN}
      tabIndex={-1}
      className="flex min-w-0 flex-col outline-none max-lg:min-h-[calc(100dvh-3.75rem)]"
    >
      {children}
    </main>
  );
}
