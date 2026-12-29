"use client";

import { useEffect, useRef } from "react";

/** الماسح يكتب الرقم كله دفعة واحدة. أبطأ من هذا لكل حرف يعني أن شخصاً يكتب */
const SCANNER_MS_PER_CHAR = 40;

/** حقل مخفي يستقبل الماسح دائماً. ما كُتب باليد يحتاج سبباً، فيُفتح له نموذج الكتابة */
export function ScannerInput({
  paused,
  onScan,
  onTyped,
}: {
  /** نافذة مفتوحة فوق الشاشة */
  paused: boolean;
  onScan: (code: string) => void;
  onTyped: (code: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const startedAt = useRef(0);
  useEffect(() => {
    if (paused) return;
    input.current?.focus();
    // بعد ضغط زر يبقى التركيز عليه، وأول حرف من الماسح يعيده إلى الحقل
    const catchScanner = (event: KeyboardEvent) => {
      if (event.key.length === 1 && event.key !== " ") input.current?.focus();
    };
    window.addEventListener("keydown", catchScanner);
    return () => window.removeEventListener("keydown", catchScanner);
  }, [paused]);
  return (
    <form
      data-instant
      onSubmit={(event) => {
        event.preventDefault();
        if (!input.current) return;
        const code = input.current.value.trim();
        input.current.value = "";
        if (!code) return;
        const perChar = (performance.now() - startedAt.current) / code.length;
        if (perChar > SCANNER_MS_PER_CHAR) onTyped(code);
        else onScan(code);
      }}
    >
      <input
        ref={input}
        aria-label="الماسح"
        autoComplete="off"
        // لوحة مفاتيح الهاتف لا تغطي النتيجة
        inputMode="none"
        onInput={(event) => {
          if (event.currentTarget.value.length === 1) startedAt.current = performance.now();
        }}
        className="absolute size-px opacity-0"
      />
    </form>
  );
}
