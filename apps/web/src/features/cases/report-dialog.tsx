"use client";

import {
  type CaseKind,
  type CasePerson,
  can,
  type Merchant,
  PROBLEM_GROUPS,
  type ProblemGroup,
  problemOf,
  REPORTABLE_KINDS,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, ChooseOption } from "@/components/choices";
import { Picked } from "@/components/picked";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api } from "@/lib/api";
import { useSearchText } from "@/lib/filters";
import { formObject, numberOrNull } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { casePeopleQuery } from "@/lib/work-queries";

const GROUPS = Object.entries(PROBLEM_GROUPS) as [ProblemGroup, string][];

/** بلاغ بمشكلة. النوع يحدد ما يلزم معه، ومن تصل إليه. من صفحة الشحنة يأتي رقمها */
export function ReportDialog({
  number = "",
  onDone,
  onClose,
}: {
  number?: string;
  onDone: (caseId: number) => void;
  onClose: () => void;
}) {
  const me = useMe();
  const [kind, setKind] = useState<CaseKind>();
  const [merchant, setMerchant] = useState<Merchant>();
  const [person, setPerson] = useState<CasePerson>();
  const about = kind && problemOf(kind).about;
  const save = useSave((fields: Record<string, string>) =>
    api<{ id: number }>("/cases", {
      method: "POST",
      body: {
        kind,
        number: fields.number?.trim() || null,
        courierId: about === "courier" ? (person?.id ?? null) : null,
        merchantId: about === "merchant" ? (merchant?.id ?? null) : null,
        branchId: numberOrNull(fields.branchId),
        value: Number(fields.value || 0),
        note: fields.note,
      },
    }),
  );
  const errors = fieldErrors(save.error);
  // رقم الشحنة يكفي لمعرفة فرعها
  const asksBranch = me.branchId === null && (about === "none" || about === "courier");
  return (
    <Dialog title="بلّغ عن مشكلة" description="تصل صاحبها فوراً، ولها موعد" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: ({ id }) => onDone(id) })}
        className="grid gap-4"
      >
        <SelectField
          label="ما المشكلة؟"
          value={kind ?? ""}
          onChange={(event) => setKind(event.target.value as CaseKind)}
          required
          error={errors.kind}
        >
          <ChooseOption />
          {GROUPS.map(([group, label]) => (
            <optgroup key={group} label={label}>
              {REPORTABLE_KINDS.filter((code) => problemOf(code).group === group).map((code) => (
                <option key={code} value={code}>
                  {problemOf(code).label}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
        {kind && <Notice tone="neutral">{problemOf(kind).guide}</Notice>}
        {(about === "shipment" || number !== "") && (
          <TextField
            label="رقم الشحنة"
            name="number"
            defaultValue={number}
            readOnly={number !== ""}
            required
            dir="ltr"
            inputMode="numeric"
            error={errors.number}
          />
        )}
        {about === "merchant" && can(me, "merchants.read") && (
          <MerchantPicker value={merchant} onChange={setMerchant} error={errors.merchantId} />
        )}
        {about === "courier" && (
          <PersonPicker value={person} onChange={setPerson} error={errors.courierId} />
        )}
        {asksBranch && number === "" && (
          <BranchField every="الإدارة العامة" error={errors.branchId} />
        )}
        {kind && about !== "shipment" && number === "" && (
          <TextField
            label="القيمة، د.ع (اختياري)"
            name="value"
            type="number"
            inputMode="numeric"
            min={0}
            dir="ltr"
            error={errors.value}
          />
        )}
        <TextArea
          label="ماذا حدث؟"
          hint="من ومتى وأين. يقرأها من يعمل عليها بعدك"
          name="note"
          required
          error={errors.note}
        />
        <FormActions save={save} label="أرسل البلاغ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** مندوب أو موظف، بالاسم */
function PersonPicker({
  value,
  onChange,
  error,
}: {
  value: CasePerson | undefined;
  onChange: (person: CasePerson | undefined) => void;
  error?: string | undefined;
}) {
  const search = useSearchText();
  const found = useQuery(casePeopleQuery(search.settled)).data;
  if (value) {
    return <Picked name={value.name} detail={value.role} onChange={() => onChange(undefined)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label="من تخصه؟"
        type="search"
        placeholder="اسم المندوب أو الموظف"
        value={search.text}
        onChange={(event) => search.setText(event.target.value)}
        error={error}
      />
      <ul className="flex flex-wrap gap-2">
        {found?.map((person) => (
          <li key={person.id}>
            <Button variant="secondary" onClick={() => onChange(person)}>
              {person.name}، {person.role}
            </Button>
          </li>
        ))}
        {found?.length === 0 && <li className="text-xs text-muted">لا أحد بهذا الاسم.</li>}
      </ul>
    </div>
  );
}
