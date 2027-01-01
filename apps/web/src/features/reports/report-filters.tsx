"use client";

import {
  addDays,
  can,
  DATE_BASES,
  type DateBasis,
  dayOfText,
  daysAgo,
  REPORT_DAYS,
  regionNamed,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Button, FilterDate, FilterSelect } from "@/components/ui";
import { isoDate } from "@/lib/format";
import { branchesQuery, merchantQuery, regionsQuery, staffNameQuery, useMe } from "@/lib/queries";
import type { Placed } from "./use-report";

const CUSTOM = "custom";
/** «today-6» تبقى آخر سبعة أيام في رابط محفوظ، والشهر تاريخه ثابت */
function periods(): [label: string, from: string, to: string][] {
  const thisMonth = `${isoDate().slice(0, 7)}-01`;
  const lastMonthEnd = addDays(thisMonth, -1);
  return [
    ["اليوم", daysAgo(0), daysAgo(0)],
    ["أمس", daysAgo(1), daysAgo(1)],
    ["آخر 7 أيام", daysAgo(6), daysAgo(0)],
    ["آخر 30 يوماً", daysAgo(29), daysAgo(0)],
    ["هذا الشهر", thisMonth, daysAgo(0)],
    ["الشهر الماضي", `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd],
  ];
}

export function PeriodPicker({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (days: { from?: string; to?: string }) => void;
}) {
  const ready = periods();
  const known = ready.find(([, first, last]) => first === from && last === to)?.[0];
  const [isChoosing, setChoosing] = useState(false);
  const isCustom = isChoosing || !known;
  const [first, last] = [dayOfText(from), dayOfText(to)];
  return (
    <>
      <FilterSelect
        label="الأيام"
        value={isCustom ? CUSTOM : known}
        onChange={({ target }) => {
          setChoosing(target.value === CUSTOM);
          // ما يختاره أيام ثابتة، فلا يبقى أحد الطرفين «أمس» في رابط محفوظ
          if (target.value === CUSTOM) onChange({ from: first, to: last });
          const [, start, end] = ready.find(([label]) => label === target.value) ?? [];
          if (start && end) onChange({ from: start, to: end });
        }}
      >
        {ready.map(([label]) => (
          <option key={label}>{label}</option>
        ))}
        <option value={CUSTOM}>أيام أختارها</option>
      </FilterSelect>
      {isCustom && (
        <>
          {/* كل حقل يرسل يومه وحده: من غيّر الاثنين بسرعة لا يرجع الأول إلى ما كان */}
          <FilterDate
            label="من يوم"
            value={first}
            min={addDays(last, 1 - REPORT_DAYS)}
            max={last}
            onChange={({ target }) => target.value && onChange({ from: target.value })}
          />
          <FilterDate
            label="إلى يوم"
            value={last}
            min={first}
            max={isoDate()}
            onChange={({ target }) => target.value && onChange({ to: target.value })}
          />
        </>
      )}
    </>
  );
}

/** من أي يوم تُعدّ الشحنة. الرقم نفسه يختلف معه، فهو بجانب الأيام دائماً */
export const BasisPicker = <Basis extends DateBasis>({
  value,
  bases,
  onChange,
}: {
  value: Basis;
  bases: readonly Basis[];
  onChange: (basis: Basis) => void;
}) => (
  <FilterSelect
    label="تُعدّ حسب"
    className="sm:w-60"
    value={value}
    onChange={({ target }) => onChange(bases.find((basis) => basis === target.value) ?? value)}
  >
    {bases.map((basis) => (
      <option key={basis} value={basis}>
        حسب {DATE_BASES[basis].label}
      </option>
    ))}
  </FilterSelect>
);

/** صف لكل ماذا: labels من عقد التقرير نفسه */
export const ByPicker = ({
  value,
  labels,
  onChange,
}: {
  value: string;
  labels: Record<string, string>;
  onChange: (by: string) => void;
}) => (
  <FilterSelect label="التقسيم" value={value} onChange={({ target }) => onChange(target.value)}>
    {Object.entries(labels).map(([code, label]) => (
      <option key={code} value={code}>
        لكل {label.replace(/^ال/, "")}
      </option>
    ))}
  </FilterSelect>
);

interface Alone {
  id: string;
  onClear: () => void;
}
/** التقرير لواحد وصلنا إليه من صفه، ويُلغى من هنا */
const Only = ({ name, onClear }: { name: string; onClear: () => void }) => (
  <Button variant="secondary" aria-label={`ألغِ الاختيار: ${name}`} onClick={onClear}>
    {name}
    <X aria-hidden className="size-4" />
  </Button>
);
export function OnlyMerchant({ id, onClear }: Alone) {
  const isAllowed = can(useMe(), "merchants.read");
  const query = useQuery({ ...merchantQuery(Number(id)), enabled: id !== "" && isAllowed });
  return id && <Only name={query.data?.name ?? "تاجر واحد"} onClear={onClear} />;
}
export function OnlyPerson({ id, onClear }: Alone) {
  const isAllowed = can(useMe(), "users.read");
  const query = useQuery({ ...staffNameQuery(id), enabled: id !== "" && isAllowed });
  return id && <Only name={query.data ?? "موظف واحد"} onClear={onClear} />;
}

/** إقليم كله أو فرع واحد، من قائمة واحدة. لا تظهر لمن يرى فرعاً واحداً */
export function PlacePicker({
  regionId,
  branchId,
  onChange,
}: Placed & { onChange: (place: Placed) => void }) {
  const me = useMe();
  const branches = useQuery(branchesQuery).data ?? [];
  const regions = useQuery(regionsQuery).data ?? [];
  if (branches.length < 2) return null;
  const inRegion = (id: number | null) => branches.filter((branch) => branch.regionId === id);
  const rest = branches.filter(({ regionId: of }) => !regions.some(({ id }) => id === of));
  return (
    <FilterSelect
      label="المكان"
      className="sm:w-56"
      value={branchId ? `branch-${branchId}` : regionId ? `region-${regionId}` : ""}
      onChange={({ target }) => {
        const [of, id = ""] = target.value.split("-");
        onChange({ regionId: of === "region" ? id : "", branchId: of === "branch" ? id : "" });
      }}
    >
      <option value="">{me.scope === "region" ? "كل فروع إقليمي" : "كل الفروع"}</option>
      {regions.map(({ id, name }) => (
        <optgroup key={id} label={name}>
          {me.scope === "company" && (
            <option value={`region-${id}`}>{regionNamed(name)} كله</option>
          )}
          <NamedOptions items={inRegion(id).map(optionOf)} />
        </optgroup>
      ))}
      <NamedOptions items={rest.map(optionOf)} />
    </FilterSelect>
  );
}
const optionOf = ({ id, name }: { id: number; name: string }) => ({ id: `branch-${id}`, name });
