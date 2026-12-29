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
  const startedAt = useRef<number | null>(null);
  useEffect(() => {
    if (paused) return;
    input.current?.focus();
    // بعد ضغط زر يبقى التركيز عليه، وأول حرف من الماسح يعيده إلى الحقل
    const catchScanner = (event: KeyboardEvent) => {
      if (!input.current || event.key.length !== 1 || event.key === " ") return;
      input.current.focus();
      // قد ينشغل المتصفح بين حرفين، فنقيس من وقت الضغط نفسه حتى ضغطة Enter
      if (!input.current.value) {
        startedAt.current = event.ctrlKey || event.metaKey ? null : event.timeStamp;
      }
    };
    window.addEventListener("keydown", catchScanner);
    return () => window.removeEventListener("keydown", catchScanner);
  }, [paused]);
  return (
    <input
      ref={input}
      data-instant
      data-scanner
      aria-label="الماسح"
      autoComplete="off"
      // لوحة مفاتيح الهاتف لا تغطي النتيجة
      inputMode="none"
      onKeyDown={(event) => {
        if (paused || event.key !== "Enter") return;
        event.preventDefault();
        const code = event.currentTarget.value.trim();
        event.currentTarget.value = "";
        const start = startedAt.current;
        startedAt.current = null;
        if (!code) return;
        if (start === null || event.timeStamp - start > SCANNER_MS_PER_CHAR * code.length) {
          onTyped(code);
        } else onScan(code);
      }}
      className="absolute size-px opacity-0"
    />
  );
}
