"use client";

/** اختيار واحد من قليل، ومع كل واحد ما يعنيه. لا شيء محدد مسبقاً */
export function RadioCards<Value extends string>({
  title,
  name,
  options,
  chosen,
  onChoose,
  error,
}: {
  title: string;
  name: string;
  options: readonly { value: Value; label: string; about?: string }[];
  chosen: Value | undefined;
  onChoose: (value: Value) => void;
  /** لازم: رفض السيرفر لهذا الحقل لا يظهر في مكان آخر */
  error: string | undefined;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-semibold">{title}</legend>
      {options.map(({ value, label, about }) => (
        <label
          key={value}
          className="flex min-h-13 items-center gap-3 rounded-control border border-line bg-sand px-4 py-2.5 has-checked:border-brand has-checked:bg-brand-tint"
        >
          <input
            type="radio"
            name={name}
            value={value}
            required
            checked={chosen === value}
            onChange={() => onChoose(value)}
            className="size-5 shrink-0 accent-brand"
          />
          <span>
            <span className="block font-semibold">{label}</span>
            {about && <span className="block text-xs text-muted">{about}</span>}
          </span>
        </label>
      ))}
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}
