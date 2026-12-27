"use client";

import clsx from "clsx";
import { CalendarDays, Search } from "lucide-react";
import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { namedDay } from "@/lib/format";

const CONTROL =
  "h-11 w-full rounded-field border-[1.5px] bg-panel px-3 text-ink placeholder:text-muted disabled:bg-sand over-blue:border-white/30 over-blue:bg-brand-deep over-blue:text-white over-blue:scheme-dark";

/** سهم المتصفح يلتصق بحافة القائمة، فنرسمه حيث تبدأ الكتابة في غيرها */
const SELECT = clsx(CONTROL, "caret appearance-none pe-9");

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
      <label htmlFor={id} className="font-semibold">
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
          error ? "border-bad" : "border-control-line",
          // الأرقام والرموز تُكتب من اليسار، لكنها تبقى محاذية لليمين مع بقية النموذج
          props.dir === "ltr" && "text-right",
          className,
        )}
      />
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...props
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        rows={3}
        {...props}
        {...fieldAria(id, error, hint)}
        className={clsx(CONTROL, "h-auto! py-2", error ? "border-bad" : "border-control-line")}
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
        className={clsx(SELECT, error ? "border-bad" : "border-control-line")}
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
      className={clsx(
        SELECT,
        "border-control-line max-sm:w-auto max-sm:min-w-36 max-sm:flex-1 sm:w-44",
        className,
      )}
    >
      {children}
    </select>
  );
}

/**
 * يوم يُختار في رأس الشاشة أو بين الفلاتر. المتصفح يكتب التاريخ بترتيب بلده هو، فيُغطى باسم اليوم
 * حتى يدخله من يكتب فيه.
 */
export function FilterDate({
  label,
  value,
  ...props
}: { label: string; value: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="relative max-sm:min-w-36 max-sm:flex-1 sm:w-44">
      <input
        {...props}
        value={value}
        type="date"
        aria-label={label}
        // الضغط في أي مكان منه يفتح التقويم، لا على أيقونته وحدها
        className={clsx(
          CONTROL,
          "peer border-control-line [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:opacity-0",
        )}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-px flex items-center justify-between rounded-control bg-panel px-3 peer-focus:hidden over-blue:bg-brand-deep"
      >
        {value && namedDay(value)}
        <CalendarDays className="size-4.5" />
      </span>
    </span>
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
    <div className="relative w-80 max-w-full max-sm:w-full">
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
        className={clsx(CONTROL, "border-control-line ps-9")}
      />
    </div>
  );
}
