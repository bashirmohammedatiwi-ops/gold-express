"use client";

import { can, GOVERNORATES, type Governorate } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { branchesQuery, useMe } from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";
import { Button, FilterSelect, SelectField } from "./ui";

export const GOVERNORATE_LIST = Object.entries(GOVERNORATES) as [Governorate, string][];

export function NamedOptions({
  items,
}: {
  items: readonly { id: number | string; name: string }[];
}) {
  return items.map(({ id, name }) => (
    <option key={id} value={id}>
      {name}
    </option>
  ));
}

export function LabelOptions({ labels }: { labels: Record<string, string> }) {
  return Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

/** يبدأ فارغاً ولا يقبل الفراغ جواباً */
export const ChooseOption = () => (
  <option value="" disabled>
    اختر
  </option>
);

type FieldProps = Omit<ComponentProps<typeof SelectField>, "children" | "label"> & {
  label?: string;
};

export const GovernorateField = (props: FieldProps) => (
  <SelectField label="المحافظة" name="governorate" required {...props}>
    <ChooseOption />
    <LabelOptions labels={GOVERNORATES} />
  </SelectField>
);

/** every: نص خيار «كل الفروع» حيث يصح، وبدونه الفرع إلزامي ويُختار وحده إذا كان واحداً */
export function BranchField({
  every,
  defaultValue,
  ...props
}: FieldProps & { every?: string; defaultValue?: number | string | undefined }) {
  const branches = useQuery(branchesQuery).data ?? [];
  const only = branches.length === 1 ? branches[0]?.id : undefined;
  return (
    <SelectField
      // القائمة تصل بعد رسم النموذج، فنعيد الرسم حتى يثبت الاختيار
      key={branches.length}
      label="الفرع"
      name="branchId"
      required={every === undefined}
      {...props}
      {...(props.value === undefined
        ? { defaultValue: defaultValue || (every === undefined ? only : undefined) || "" }
        : {})}
    >
      {every === undefined ? <ChooseOption /> : <option value="">{every}</option>}
      <NamedOptions items={branches} />
    </SelectField>
  );
}

/** وجهة رحلة أو كيس: أي فرع في الشركة غير هذا */
export function DestinationField({
  from,
  defaultValue,
  onChange,
  error,
}: {
  from: number;
  defaultValue?: number | undefined;
  onChange?: (branchId: number) => void;
  error?: string | undefined;
}) {
  const branches = useQuery(branchNamesQuery).data ?? [];
  return (
    <SelectField
      key={branches.length}
      label="إلى فرع"
      name="toBranchId"
      defaultValue={defaultValue ?? ""}
      onChange={(event) => onChange?.(Number(event.target.value))}
      required
      error={error}
    >
      <ChooseOption />
      <NamedOptions items={branches.filter(({ id }) => id !== from)} />
    </SelectField>
  );
}

/** يُزال فلتر الرابط حتى لمن لا يستطيع قراءة دليل الفروع أو يرى فرعاً واحداً. */
export function BranchFilter({
  value,
  onChange,
  label = "الفرع",
  every = "كل الفروع",
  hasOffice = false,
}: {
  value: string;
  onChange: (branchId: string) => void;
  label?: string;
  every?: string;
  /** يختار الإدارة العامة وحدها أيضاً، وقيمتها OFFICE */
  hasOffice?: boolean;
}) {
  const mayRead = can(useMe(), "branches.read");
  const query = useQuery({ ...branchesQuery, enabled: mayRead });
  // التعطيل يمنع الطلب ولا يمنع ظهور بيانات مخزنة سابقاً في الذاكرة.
  const branches = mayRead && !query.isError ? (query.data ?? []) : [];
  if (branches.length < 2) {
    if (!value) return null;
    return (
      <Button variant="secondary" onClick={() => onChange("")}>
        إزالة تصفية {label}
      </Button>
    );
  }
  const known = (hasOffice && value === OFFICE) || branches.some(({ id }) => String(id) === value);
  return (
    <FilterSelect label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{every}</option>
      {value && !known && (
        <option value={value} disabled>
          خارج القائمة
        </option>
      )}
      {hasOffice && <option value={OFFICE}>الإدارة العامة</option>}
      <NamedOptions items={branches} />
    </FilterSelect>
  );
}
export const OFFICE = "office";
