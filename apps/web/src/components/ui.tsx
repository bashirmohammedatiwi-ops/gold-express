"use client";

import clsx from "clsx";
import { Check, Copy, Search, X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useId,
  useState,
} from "react";
import { RequestError } from "@/lib/api";

const BUTTONS = {
  primary: "bg-ink text-white hover:bg-ink-soft",
  secondary: "border border-line bg-white hover:bg-page",
  danger: "border border-bad/30 bg-white text-bad hover:bg-bad-wash",
  quiet: "text-muted hover:bg-page hover:text-ink",
};

export function Button({
  variant = "primary",
  busy = false,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTONS; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={clsx(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55",
        BUTTONS[variant],
        className,
      )}
    >
      {busy ? "لحظة…" : children}
    </button>
  );
}

const CONTROL =
  "h-10 w-full rounded-lg border bg-white px-3 text-sm placeholder:text-muted/70 disabled:bg-page";

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-note`} className={clsx("text-xs", error ? "text-bad" : "text-muted")}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
}

const fieldAria = (id: string, error: string | undefined, hint: ReactNode) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error || hint ? `${id}-note` : undefined,
});

export function TextField({
  label,
  hint,
  error,
  className,
  ...props
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        {...props}
        {...fieldAria(id, error, hint)}
        className={clsx(
          CONTROL,
          error ? "border-bad" : "border-line",
          // الأرقام والرموز تُكتب من اليسار، لكنها تبقى محاذية لليمين مع بقية النموذج
          props.dir === "ltr" && "text-right",
          className,
        )}
      />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  children,
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        {...props}
        {...fieldAria(id, error, hint)}
        className={clsx(CONTROL, error ? "border-bad" : "border-line")}
      >
        {children}
      </select>
    </Field>
  );
}

export function FilterSelect({
  label,
  className,
  children,
  ...props
}: { label: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      aria-label={label}
      className={clsx(CONTROL, "border-line sm:w-44", className)}
    >
      {children}
    </select>
  );
}

export function SearchInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search
        aria-hidden
        className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={clsx(CONTROL, "border-line ps-9")}
      />
    </div>
  );
}

const TONES = {
  neutral: "bg-page text-muted",
  good: "bg-good-wash text-good",
  warn: "bg-gold-wash text-gold-deep",
  bad: "bg-bad-wash text-bad",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <div
      role={tone === "bad" ? "alert" : undefined}
      className={clsx("rounded-lg px-4 py-3 text-sm", TONES[tone])}
    >
      {children}
    </div>
  );
}

/** يعرض رسالة الخطأ العامة فقط. أخطاء الحقول تظهر تحت حقولها */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof RequestError && Object.keys(error.fields).length > 0) return null;
  return <Notice tone="bad">{error instanceof Error ? error.message : "حدث خطأ"}</Notice>;
}

export const fieldErrors = (error: unknown): Record<string, string> =>
  error instanceof RequestError ? error.fields : {};

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={clsx("rounded-xl border border-line bg-white", className)}>
      {children}
    </section>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-start text-xs text-muted">
            {head.map((title) => (
              <th
                key={title}
                scope="col"
                className="px-4 py-3 text-start font-medium whitespace-nowrap"
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-4 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  );
}

/** حالات التحميل والخطأ والفراغ لكل قائمة */
export function ListState({
  query,
  empty,
  emptyText,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  empty: boolean;
  emptyText: string;
}) {
  if (query.error) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-12 text-sm">
        <p role="alert">{query.error.message}</p>
        <Button variant="secondary" onClick={() => query.refetch()}>
          حاول مرة ثانية
        </Button>
      </div>
    );
  }
  if (query.isPending) {
    return <p className="px-4 py-12 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }
  return empty ? <p className="px-4 py-12 text-center text-sm text-muted">{emptyText}</p> : null;
}

export function LoadMore({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
}) {
  if (!query.hasNextPage) return null;
  return (
    <div className="flex justify-center border-t border-line p-3">
      <Button variant="quiet" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        عرض المزيد
      </Button>
    </div>
  );
}

export function Dialog({
  title,
  description,
  onClose,
  dismissable = true,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  /** false للمعلومات التي تظهر مرة واحدة، حتى لا تضيع بضغطة خارج النافذة */
  dismissable?: boolean;
  children: ReactNode;
}) {
  const keepOpen = (event: Event) => {
    if (!dismissable) event.preventDefault();
  };
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-ink/45" />
        <RadixDialog.Content
          onInteractOutside={keepOpen}
          onEscapeKeyDown={keepOpen}
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[calc(100dvh-2rem)] max-w-lg -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <RadixDialog.Title className="text-lg font-bold">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1 text-sm text-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            {dismissable && (
              <RadixDialog.Close
                aria-label="إغلاق"
                className="-m-2 rounded-lg p-2 text-muted hover:bg-page hover:text-ink"
              >
                <X aria-hidden className="size-5" />
              </RadixDialog.Close>
            )}
          </div>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function CopyButton({ text }: { text: string }) {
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
      {{ idle: "نسخ", copied: "تم النسخ", failed: "انسخه يدوياً" }[state]}
    </Button>
  );
}
