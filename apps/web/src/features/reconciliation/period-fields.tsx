"use client";

import type { ReconcileCovers, ReconcileWords } from "@dahab/shared";
import { RadioCards } from "@/components/radio-cards";
import { DateField } from "@/components/ui";
import { isoDate } from "@/lib/format";

export interface AskedPeriod {
  from: string;
  to: string;
  covers: ReconcileCovers;
}
/** من أول الشهر إلى اليوم: الكشف يُكتب آخره */
export const thisMonth = (): AskedPeriod => ({
  ...{ from: `${isoDate().slice(0, 7)}-01`, to: isoDate(), covers: "ended" },
});

/** أي أيام، وماذا يحمل كشفها */
export function PeriodFields({
  period,
  words,
  errors,
  onChange,
}: {
  period: AskedPeriod;
  words: Pick<ReconcileWords, "covers">;
  errors: Record<string, string>;
  onChange: (change: Partial<AskedPeriod>) => void;
}) {
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <DateField
          label="من يوم"
          value={period.from}
          max={isoDate()}
          required
          onChange={(event) => onChange({ from: event.target.value })}
          error={errors.from}
        />
        <DateField
          label="إلى يوم"
          value={period.to}
          max={isoDate()}
          required
          onChange={(event) => onChange({ to: event.target.value })}
          error={errors.to}
        />
      </div>
      <RadioCards
        title="ماذا في الكشف؟"
        name="covers"
        options={(["ended", "all"] as const).map((value) => ({ value, ...words.covers[value] }))}
        chosen={period.covers}
        onChoose={(covers) => onChange({ covers })}
        error={errors.covers}
      />
    </>
  );
}
