"use client";

import {
  counted,
  daysAgo,
  FAILURE_REASONS,
  type FilterValues,
  GOVERNORATES,
  MONEY_PLACES,
  STATUS_LABELS,
  UNPAID_DUES,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import {
  AmountField,
  Button,
  CheckLine,
  DateField,
  Dialog,
  SelectField,
  TextField,
} from "@/components/ui";
import { isoDate } from "@/lib/format";
import { branchesQuery, couriersQuery, useMe } from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";

interface PartProps {
  filters: FilterValues;
  onChange: (values: FilterValues) => void;
}

/** كل الشروط مجموعة كما يسأل عنها الموظف. الاختيار يعمل فوراً، فتُرى القائمة خلفه */
export function ConditionsDialog({ onClose, ...part }: PartProps & { onClose: () => void }) {
  return (
    <Dialog wide title="أي شحنات؟" onClose={onClose}>
      <div className="grid gap-6">
        <Group title="أين هي">
          <Places {...part} />
        </Group>
        <Group title="متى">
          <Times {...part} />
        </Group>
        <Group title="المال">
          <Money {...part} />
        </Group>
        <Group title="ما بها">
          <Troubles {...part} />
        </Group>
        <Button size="main" onClick={onClose}>
          اعرضها
        </Button>
      </div>
    </Dialog>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="grid gap-4 sm:grid-cols-2">
    <legend className="mb-2 font-display text-lg font-bold">{title}</legend>
    {children}
  </fieldset>
);

/** قائمة خيارها الأول «أي شيء»: لا شرط */
function Choice({
  label,
  name,
  any,
  filters,
  onChange,
  children,
}: PartProps & { label: string; name: keyof FilterValues; any: string; children: ReactNode }) {
  return (
    <SelectField
      label={label}
      value={filters[name] ?? ""}
      onChange={(event) => onChange({ [name]: event.target.value })}
    >
      <option value="">{any}</option>
      {children}
    </SelectField>
  );
}

function Flag({
  name,
  filters,
  onChange,
  children,
}: PartProps & { name: keyof FilterValues; children: ReactNode }) {
  return (
    <CheckLine
      checked={filters[name] === "true"}
      onChange={(on) => onChange({ [name]: on ? "true" : "" })}
    >
      {children}
    </CheckLine>
  );
}

function Places(part: PartProps) {
  const me = useMe();
  const mine = useQuery(branchesQuery).data ?? [];
  const all = useQuery(branchNamesQuery).data ?? [];
  // المندوبون قائمة لكل فرع، فيظهرون حين يُعرف الفرع
  const branchId = me.branchId ?? (Number(part.filters.atBranchId) || null);
  const couriers = useQuery({ ...couriersQuery(branchId ?? 0), enabled: branchId !== null }).data;
  return (
    <>
      <Choice {...part} label="الحالة" name="status" any="أي حالة">
        <LabelOptions labels={STATUS_LABELS} />
      </Choice>
      <Choice {...part} label="الاتجاه" name="direction" any="ذاهبة أو راجعة">
        <option value="forward">ذاهبة إلى الزبون</option>
        <option value="return">راجعة إلى التاجر</option>
      </Choice>
      {mine.length > 1 && (
        <Choice {...part} label="موجودة الآن في فرع" name="atBranchId" any="أي فرع">
          <NamedOptions items={mine} />
        </Choice>
      )}
      <Choice {...part} label="خرجت من فرع" name="fromBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="وجهتها فرع" name="toBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="دخلت مخزن فرع، ولو خرجت منه" name="passedBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="محافظة الزبون" name="governorate" any="أي محافظة">
        <LabelOptions labels={GOVERNORATES} />
      </Choice>
      {couriers && (
        <Choice {...part} label="بعهدة المندوب" name="courierId" any="أي أحد">
          <NamedOptions items={couriers.map(({ id, fullName }) => ({ id, name: fullName }))} />
        </Choice>
      )}
    </>
  );
}

function Times(part: PartProps) {
  return (
    <>
      <Period label="أُضيفت" first="createdFrom" last="createdTo" {...part} />
      <Period label="دخلت المخزن" first="storedFrom" last="storedTo" {...part} />
      <Period label="سُلّمت" first="deliveredFrom" last="deliveredTo" {...part} />
      <Period label="آخر حركتها" first="movedFrom" last="movedTo" {...part} />
      <Choice {...part} label="مؤجلة إلى" name="postponed" any="مؤجلة أو لا">
        <option value="past">موعد فات</option>
        <option value="today">اليوم</option>
        <option value="later">ما بعد اليوم</option>
      </Choice>
      <Choice {...part} label="بلا حركة منذ" name="idleDays" any="تحركت أو لا">
        {withCurrent(["1", "2", "3", "5", "7", "14", "30"], part.filters.idleDays).map((days) => (
          <option key={days} value={days}>
            {counted(Number(days), "day")} فأكثر
          </option>
        ))}
      </Choice>
      <Flag {...part} name="late">
        متأخرة: لم تتحرك منذ يوم
      </Flag>
    </>
  );
}

/** قيمة جاءت من جملة أو رابط وليست بين الخيارات تُعرض معها، فلا يظهر الشرط فارغاً */
const withCurrent = (options: string[], current: string | undefined): string[] =>
  current && !options.includes(current) ? [...options, current] : options;

const PERIODS = [
  ["اليوم", daysAgo(0), daysAgo(0)],
  ["أمس", daysAgo(1), daysAgo(1)],
  ["آخر 7 أيام", daysAgo(6), daysAgo(0)],
  ["آخر 30 يوماً", daysAgo(29), daysAgo(0)],
] as const;
const CUSTOM = "custom";

type PeriodOf = "created" | "stored" | "delivered" | "moved";
function Period({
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

const DOCUMENTS = [
  ["payoutId", "دفعة التاجر رقم"],
  ["closingId", "إقفال المندوب رقم"],
  ["tripId", "الرحلة رقم"],
] as const;

function Money(part: PartProps) {
  const { filters, onChange } = part;
  return (
    <>
      <Choice {...part} label="أين مالها" name="money" any="أي مكان">
        <optgroup label="النقد الآن">
          <LabelOptions labels={MONEY_PLACES} />
        </optgroup>
        <optgroup label="حق التاجر">
          <LabelOptions labels={UNPAID_DUES} />
        </optgroup>
      </Choice>
      {DOCUMENTS.map(([name, label]) => (
        <TextField
          key={name}
          label={label}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={1}
          defaultValue={filters[name]}
          onBlur={(event) => onChange({ [name]: event.target.value })}
        />
      ))}
      <AmountField
        label="المبلغ من"
        required={false}
        min={0}
        defaultValue={filters.minAmount}
        onBlur={(event) => onChange({ minAmount: event.target.value })}
      />
      <AmountField
        label="إلى"
        required={false}
        min={0}
        defaultValue={filters.maxAmount}
        onBlur={(event) => onChange({ maxAmount: event.target.value })}
      />
    </>
  );
}

function Troubles(part: PartProps) {
  return (
    <>
      <Choice {...part} label="سبب التعثر" name="reason" any="أي سبب أو بلا سبب">
        <LabelOptions labels={FAILURE_REASONS} />
      </Choice>
      <Choice {...part} label="خرجت إلى الزبون" name="minAttempts" any="أي عدد">
        {withCurrent(["1", "2", "3", "4"], part.filters.minAttempts).map((times) => (
          <option key={times} value={times}>
            {counted(Number(times), "time")} فأكثر
          </option>
        ))}
      </Choice>
      <Flag {...part} name="open">
        لم تنته بعد
      </Flag>
      <Flag {...part} name="needsArea">
        بلا منطقة
      </Flag>
      <Flag {...part} name="offHours">
        سُلّمت خارج الدوام وتنتظر توضيحاً
      </Flag>
    </>
  );
}
