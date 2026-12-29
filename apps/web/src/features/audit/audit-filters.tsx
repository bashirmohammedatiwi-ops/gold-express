"use client";

import {
  AUDIT_ACTIONS,
  AUDIT_FIELD_NAMES,
  AUDIT_GROUP_LABELS,
  type AuditGroup,
  actionsOf,
  can,
  isShipmentNumber,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, LabelOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Picked } from "@/components/picked";
import { Button, FilterDate, SearchInput, SelectField, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { isoDate } from "@/lib/format";
import { branchesQuery, staffNameQuery, useMe, usersQuery } from "@/lib/queries";

export const AUDIT_FILTERS = [
  "number",
  "from",
  "to",
  "group",
  "action",
  "field",
  "userId",
  "branchId",
] as const;
export type AuditFilters = Record<(typeof AUDIT_FILTERS)[number], string>;
interface Props {
  filters: AuditFilters;
  onChange: (change: Partial<AuditFilters>) => void;
}
const MANY = 5;

/** الشحنة والأيام أمامه، والبقية خلف زر يقول ما اختير منها */
export function AuditFilterBar({ filters, onChange }: Props) {
  const { group, action, field, userId, branchId, from, to } = filters;
  const person = usePersonName(userId);
  const branches = useQuery(branchesQuery).data ?? [];
  const branch = branches.find(({ id }) => String(id) === branchId)?.name;
  const [number, setNumber] = useState(filters.number);
  const isNarrowed = Object.values(filters).some(Boolean);
  return (
    <div className="flex flex-wrap items-start gap-2.5 border-b border-line p-4">
      <NumberSearch
        text={number}
        onType={setNumber}
        onChange={(whole) => onChange({ number: whole })}
      />
      <div className="flex gap-2.5 max-sm:w-full max-sm:*:min-w-0">
        <FilterDate
          label="من يوم"
          value={from}
          max={to || isoDate()}
          onChange={({ target }) => onChange({ from: target.value })}
        />
        <FilterDate
          label="إلى يوم"
          value={to}
          min={from}
          max={isoDate()}
          onChange={({ target }) => onChange({ to: target.value })}
        />
      </div>
      <FiltersButton
        title="ابحث في السجل"
        empty="بالموظف أو ما تغيّر"
        chosen={[
          person,
          action ? AUDIT_ACTIONS[action as keyof typeof AUDIT_ACTIONS] : groupLabel(group),
          field && `تغيّر فيه: ${field}`,
          branch,
        ]}
      >
        <PersonChoice id={userId} name={person} onChange={(id) => onChange({ userId: id })} />
        <SelectField
          label="ما تغيّر"
          value={field}
          onChange={({ target }) => onChange({ field: target.value })}
        >
          <option value="">أي شيء</option>
          {AUDIT_FIELD_NAMES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </SelectField>
        <SelectField
          label="النوع"
          value={group}
          onChange={({ target }) => onChange({ group: target.value, action: "" })}
        >
          <option value="">كل الأنواع</option>
          <LabelOptions labels={AUDIT_GROUP_LABELS} />
        </SelectField>
        {group in AUDIT_GROUP_LABELS && (
          <SelectField
            label="الفعل"
            value={action}
            onChange={({ target }) => onChange({ action: target.value })}
          >
            <option value="">كل أفعاله</option>
            {actionsOf(group as AuditGroup).map((code) => (
              <option key={code} value={code}>
                {AUDIT_ACTIONS[code]}
              </option>
            ))}
          </SelectField>
        )}
        {branches.length > 1 && (
          <BranchField
            every="كل الفروع"
            value={branchId}
            onChange={({ target }) => onChange({ branchId: target.value })}
          />
        )}
      </FiltersButton>
      {isNarrowed && (
        <Button
          variant="quiet"
          onClick={() => {
            setNumber("");
            onChange(Object.fromEntries(AUDIT_FILTERS.map((key) => [key, ""])));
          }}
        >
          امسح البحث
        </Button>
      )}
    </div>
  );
}

const groupLabel = (group: string): string | undefined =>
  group in AUDIT_GROUP_LABELS ? AUDIT_GROUP_LABELS[group as AuditGroup] : undefined;

/** يُرسل حين يكتمل الرقم وتصح خانته الأخيرة، فلا يُبحث عن نصف رقم */
function NumberSearch({
  text,
  onType,
  onChange,
}: {
  text: string;
  onType: (text: string) => void;
  onChange: (number: string) => void;
}) {
  const isWhole = (number: string) => number === "" || isShipmentNumber(number);
  const write = (typed: string) => {
    onType(typed);
    if (isWhole(typed.trim())) onChange(typed.trim());
  };
  return (
    <div className="max-sm:w-full">
      <SearchInput label="رقم شحنة" value={text} onChange={write} />
      {!isWhole(text.trim()) && (
        <p className="mt-1 text-xs text-muted">اكتب رقم الشحنة كاملاً، عشرة أرقام.</p>
      )}
    </div>
  );
}

function usePersonName(id: string): string | undefined {
  const isAllowed = can(useMe(), "users.read");
  const { data } = useQuery({ ...staffNameQuery(id), enabled: id !== "" && isAllowed });
  return id === "" ? undefined : (data ?? "موظف واحد");
}

function PersonChoice({
  id,
  name,
  onChange,
}: {
  id: string;
  name: string | undefined;
  onChange: (id: string) => void;
}) {
  const isAllowed = can(useMe(), "users.read");
  const search = useSearchText();
  const query = useInfiniteQuery({
    ...usersQuery({ q: search.settled }),
    enabled: isAllowed && search.settled !== "",
  });
  if (id) {
    return (
      <Picked name={name ?? ""} detail="ما فعله، وما فُعل بحسابه" onChange={() => onChange("")} />
    );
  }
  if (!isAllowed) return null;
  const people = search.settled === "" ? [] : (query.data?.pages[0]?.items ?? []);
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label="الموظف"
        type="search"
        placeholder="اسمه أو رقم موبايله"
        value={search.text}
        onChange={({ target }) => search.setText(target.value)}
      />
      <ul className="flex flex-wrap gap-2">
        {people.slice(0, MANY).map((person) => (
          <li key={person.id}>
            <Button variant="secondary" onClick={() => onChange(person.id)}>
              {person.fullName}، {person.branchName ?? person.regionName ?? person.roleLabel}
            </Button>
          </li>
        ))}
        {query.isSuccess && people.length === 0 && search.settled !== "" && (
          <li className="text-xs text-muted">لا أحد بهذا الاسم.</li>
        )}
      </ul>
    </div>
  );
}
