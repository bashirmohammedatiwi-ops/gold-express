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
import { useState } from "react";
import { BranchField, ChooseOption } from "@/components/choices";
import {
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
import { formObject, numberOrNull } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { PersonPicker } from "./person-picker";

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
