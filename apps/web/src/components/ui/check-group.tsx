import type { ReactNode } from "react";

export function CheckLine({
  checked,
  disabled = false,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2.5">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 shrink-0 accent-brand"
      />
      <span>{children}</span>
    </label>
  );
}

/** اختيار أكثر من قيمة من قائمة قصيرة */
export function CheckGroup<Value extends string>({
  title,
  options,
  chosen,
  onChange,
  error,
}: {
  title: string;
  options: [value: Value, label: string][];
  chosen: readonly Value[];
  onChange: (chosen: Value[]) => void;
  error: string | undefined;
}) {
  return (
    <fieldset className="grid gap-x-4 sm:grid-cols-2">
      <legend className="mb-1 font-semibold">{title}</legend>
      {options.map(([value, label]) => (
        <CheckLine
          key={value}
          checked={chosen.includes(value)}
          onChange={(on) =>
            onChange(on ? [...chosen, value] : chosen.filter((other) => other !== value))
          }
        >
          {label}
        </CheckLine>
      ))}
      {error && <p className="text-xs text-bad sm:col-span-2">{error}</p>}
    </fieldset>
  );
}
