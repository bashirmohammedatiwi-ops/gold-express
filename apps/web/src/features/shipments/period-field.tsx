import { daysAgo } from "@dahab/shared";
import { DateField, SelectField } from "@/components/ui";
import { isoDate } from "@/lib/format";
import type { PartProps } from "./conditions-dialog";

const PERIODS = [
  ["اليوم", daysAgo(0), daysAgo(0)],
  ["أمس", daysAgo(1), daysAgo(1)],
  ["آخر 7 أيام", daysAgo(6), daysAgo(0)],
  ["آخر 30 يوماً", daysAgo(29), daysAgo(0)],
] as const;
const CUSTOM = "custom";

type PeriodOf = "created" | "stored" | "delivered" | "moved" | "out";
/** أيام جاهزة تُحسب من اليوم، أو يومان يختارهما */
export function Period({
  label,
  first,
  last,
  filters,
  onChange,
}: PartProps & {
  label: string;
  first: `${PeriodOf}From`;
  last: `${PeriodOf}To`;
}) {
  const [from, to] = [filters[first] ?? "", filters[last] ?? ""];
  const known = PERIODS.find(([, start, end]) => start === from && end === to)?.[0];
  const value = known ?? (from || to ? CUSTOM : "");
  const choose = (chosen: string) => {
    const [, start, end] = PERIODS.find(([name]) => name === chosen) ?? [];
    onChange(
      chosen === CUSTOM
        ? { [first]: isoDate(), [last]: "" }
        : { [first]: start ?? "", [last]: end ?? "" },
    );
  };
  return (
    <div className="grid content-start gap-2">
      <SelectField label={label} value={value} onChange={(event) => choose(event.target.value)}>
        <option value="">أي وقت</option>
        {PERIODS.map(([name]) => (
          <option key={name}>{name}</option>
        ))}
        <option value={CUSTOM}>أيام أختارها</option>
      </SelectField>
      {value === CUSTOM && (
        <div className="grid grid-cols-2 gap-2">
          <DateField
            label="من"
            value={from}
            max={to || undefined}
            onChange={(event) => onChange({ [first]: event.target.value })}
          />
          <DateField
            label="إلى"
            value={to}
            min={from || undefined}
            onChange={(event) => onChange({ [last]: event.target.value })}
          />
        </div>
      )}
    </div>
  );
}
