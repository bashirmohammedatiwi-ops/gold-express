"use client";

import { type ComponentProps, useRef } from "react";
import { Button } from "@/components/ui";

/** زر يفتح ملفات الجهاز. الحقل نفسه مخفي لأن المتصفح يرسمه بلغته */
export function FilePick({
  label,
  name,
  accept,
  busy = false,
  variant = "secondary",
  size,
  onPick,
}: {
  label: string;
  /** اسم الحقل لقارئ الشاشة */
  name: string;
  /** امتدادات أو أنواع، كما يكتبها المتصفح */
  accept: string;
  busy?: boolean;
  onPick: (file: File) => void;
} & Pick<ComponentProps<typeof Button>, "variant" | "size">) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={name}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // ليُقبل الملف نفسه بعد تصحيحه
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
      <Button variant={variant} size={size} busy={busy} onClick={() => input.current?.click()}>
        {label}
      </Button>
    </>
  );
}
