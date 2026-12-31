"use client";

import clsx from "clsx";
import { Check, ChevronLeft, Copy } from "lucide-react";
import Link from "next/link";
import {
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

const BUTTONS = {
  primary:
    "bg-brand text-white hover:brightness-90 over-blue:bg-white over-blue:text-hero over-blue:hover:bg-on-brand-muted",
  secondary:
    "bg-brand-tint text-link hover:brightness-95 over-blue:bg-white/15 over-blue:text-white over-blue:hover:bg-white/25",
  danger:
    "bg-bad-wash text-bad hover:brightness-95 over-blue:bg-white/15 over-blue:text-white over-blue:hover:bg-white/25",
  quiet: "text-link hover:bg-sand over-blue:text-white over-blue:hover:bg-white/10",
  /** واحد في الشاشة كحد أقصى: الإجراء الذي ينتظر فعلاً */
  gold: "bg-gold text-on-gold hover:brightness-95",
};
type Variant = keyof typeof BUTTONS;

const SIZES = {
  normal: "h-11 px-4",
  /** الزر الرئيسي في شاشات العمل، يُضغط بالإبهام */
  main: "min-h-14.5 px-6 py-2 text-lg",
};
type Size = keyof typeof SIZES;

const BUTTON =
  "motion-safe:transition-colors motion-safe:active:translate-y-px inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-bold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-55";

export function Button({
  variant = "primary",
  size = "normal",
  busy = false,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={clsx(BUTTON, SIZES[size], BUTTONS[variant], className)}
    >
      {busy ? "لحظة…" : children}
    </button>
  );
}

/** رابط بشكل زر، لما ينقل إلى شاشة أخرى */
export function ButtonLink({
  variant = "secondary",
  size = "normal",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link {...props} className={clsx(BUTTON, SIZES[size], BUTTONS[variant], className)} />;
}

const COPY_LABELS = { idle: "نسخ", copied: "تم النسخ", failed: "انسخه يدوياً" };
export function CopyButton({ text, labels = COPY_LABELS }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setState("copied"),
      () => setState("failed"),
    );
  return (
    <Button variant="secondary" onClick={copy}>
      {state === "copied" ? (
        <Check aria-hidden className="size-4" />
      ) : (
        <Copy aria-hidden className="size-4" />
      )}
      {labels[state]}
    </Button>
  );
}

interface CopyButtonProps {
  text: string;
  /** لصفحة بلغة أخرى */
  labels?: typeof COPY_LABELS | undefined;
}

/** زر اختيار ضمن فلتر، يبقى مضغوطاً عند تفعيله */
export function Toggle({
  pressed,
  onChange,
  children,
}: {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
      className={clsx(
        "h-11 shrink-0 rounded-control px-3.5 font-semibold whitespace-nowrap",
        pressed ? "bg-brand text-white" : "bg-sand hover:bg-brand-tint",
      )}
    >
      {children}
    </button>
  );
}

/**
 * خيارات فلتر في سطر واحد. على الهاتف يُسحب جانباً، فلا يأخذ ثلاثة أسطر.
 * والمختار يُجلب إلى داخل الشاشة، وإلا قرأ الموظف قائمة لا يعرف بمَ صُفّيت.
 */
export function Strip({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const shown = useRef("");
  useEffect(() => {
    const box = row.current;
    const chosen = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !chosen) return;
    // عدد يصل بعد فتح الشاشة يوسّع الأزرار فيدفعه خارجها. ومن سحب السطر بيده لا نعيده
    const place = `${[...box.children].indexOf(chosen)} ${chosen.offsetLeft} ${chosen.offsetWidth}`;
    if (shown.current === place) return;
    shown.current = place;
    const frame = box.getBoundingClientRect();
    const rect = chosen.getBoundingClientRect();
    if (rect.left < frame.left || rect.right > frame.right)
      box.scrollLeft += (rect.left + rect.right - frame.left - frame.right) / 2;
  });
  return (
    <div
      ref={row}
      className="flex gap-2 max-md:-mx-4 max-md:basis-[calc(100%+2rem)] max-md:overflow-x-auto max-md:px-4 max-md:py-1 md:flex-wrap"
    >
      {children}
    </div>
  );
}

export const textLink =
  "font-semibold text-link underline decoration-transparent underline-offset-4 hover:decoration-current";

/** رابط آخر عمود في القوائم */
export function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="inline-flex min-h-11 items-center gap-1 font-semibold text-link"
    >
      فتح
      <ChevronLeft aria-hidden className="size-4" />
    </Link>
  );
}
