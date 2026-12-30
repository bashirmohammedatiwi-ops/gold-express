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
  toLatinDigits,
} from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, ChooseOption } from "@/components/choices";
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
import { api, isOffline, RequestError } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { forgetSaved } from "@/lib/unsaved";
import { PersonPicker } from "./person-picker";

const GROUPS = Object.entries(PROBLEM_GROUPS) as [ProblemGroup, string][];

/** بلاغ بمشكلة. النوع يحدد ما يلزم معه، ومن تصل إليه. من صفحة الشحنة يأتي رقمها */
interface Props {
  number?: string;
  onDone: (caseId: number) => void;
  onClose: () => void;
}
export function ReportDialog(props: Props) {
  const me = useMe();
  const scope = useTicketScope();
  if (!scope || !can(me, "cases.work")) return null;
  return <ReportForm key={JSON.stringify([scope, props.number])} scope={scope} {...props} />;
}
type Receipt = { id: number; restricted?: boolean };
function ReportForm({ number = "", scope, onDone, onClose }: Props & { scope: string }) {
  const client = useQueryClient();
  const [uncertain, setUncertain] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const me = useMe();
  const [kind, setKind] = useState<CaseKind>();
  const [merchant, setMerchant] = useState<Merchant>();
  const [person, setPerson] = useState<CasePerson>();
  const about = kind && problemOf(kind).about;
  const save = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: (body: object) => api<Receipt>("/cases", { method: "POST", body }),
    onError: (error) => {
      if (
        isOffline(error) ||
        (error instanceof RequestError && (error.status >= 500 || error.status === 408))
      )
        setUncertain(true);
      else if (error instanceof RequestError && error.status === 422 && error.code === "invalid")
        setUncertain(false);
    },
    onSuccess: (_, body) => {
      void client.invalidateQueries({ queryKey: ["cases"] });
      void client.invalidateQueries({ queryKey: ["overview"] });
      const rule = kind && problemOf(kind);
      if (rule?.holdsDue || rule?.stopsEarlyMoney)
        void client.invalidateQueries({
          predicate: ({ queryKey: [key] }) =>
            typeof key === "string" &&
            (["merchant", "payout", "payouts", "payable"].includes(key) ||
              key.startsWith("merchants/")),
        });
      if ("number" in body && body.number)
        void client.invalidateQueries({ queryKey: ["shipment", body.number] });
    },
  });
  const confirmed = ({ id, restricted }: Receipt) => {
    forgetSaved();
    if (!restricted) onDone(id);
  };
  if (save.data?.restricted)
    return (
      <Dialog title="سُجّل البلاغ" onClose={onClose}>
        <div className="grid gap-4">
          <p>
            رقم البلاغ <b>{save.data.id}</b>. وصل إلى الجهة المختصة، ولا يتيح حسابك فتح تفاصيله.
          </p>
          <Button variant="gold" onClick={onClose}>
            تم
          </Button>
        </div>
      </Dialog>
    );
  const locked = save.isPending || uncertain || save.isSuccess;
  const errors = fieldErrors(save.error);
  const asksBranch =
    me.branchId === null &&
    (about === "none" || (about === "courier" && !!errors.branchId && me.scope === "region")) &&
    can(me, "branches.read");
  const choices = REPORTABLE_KINDS.filter((code) => {
    const target = problemOf(code).about;
    if (number) return target === "shipment";
    if (target === "merchant") return can(me, "merchants.read");
    if (target === "none" && me.scope === "region") return can(me, "branches.read");
    return true;
  });
  const incomplete =
    !kind || (about === "merchant" && !merchant) || (about === "courier" && !person);
  return (
    <Dialog
      title="بلّغ عن مشكلة"
      description={
        number ? "يُربط البلاغ بالشحنة المعروضة" : "اختر نوع المشكلة لتحديد البيانات المطلوبة"
      }
      dismissable={!locked}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const fields = formObject(event);
          if (locked || incomplete) return;
          save.mutate(
            {
              kind,
              requestId,
              expectedUserId: me.id,
              number:
                about === "shipment"
                  ? toLatinDigits((number || fields.number || "").trim()).replace(/\s+/g, "") ||
                    null
                  : null,
              courierId: about === "courier" ? (person?.id ?? null) : null,
              merchantId: about === "merchant" ? (merchant?.id ?? null) : null,
              branchId: asksBranch ? numberOrNull(fields.branchId) : null,
              value: about === "shipment" ? 0 : Number(fields.value || 0),
              note: fields.note?.trim(),
            },
            { onSuccess: confirmed },
          );
        }}
        className="grid gap-3"
      >
        <fieldset disabled={locked} className="grid min-w-0 gap-3">
          <SelectField
            label="ما المشكلة؟"
            value={kind ?? ""}
            onChange={(event) => {
              setKind((event.target.value as CaseKind) || undefined);
              setPerson(undefined);
              setMerchant(undefined);
              if (!uncertain) save.reset();
            }}
            required
            error={errors.kind}
          >
            <ChooseOption />
            {GROUPS.filter(([group]) =>
              choices.some((code) => problemOf(code).group === group),
            ).map(([group, label]) => (
              <optgroup key={group} label={label}>
                {choices
                  .filter((code) => problemOf(code).group === group)
                  .map((code) => (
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
            <MerchantPicker
              key={kind}
              scope={scope}
              value={merchant}
              onChange={setMerchant}
              error={errors.merchantId}
            />
          )}
          {about === "courier" && (
            <PersonPicker
              key={kind}
              value={person}
              onChange={(p) => {
                setPerson(p);
                save.reset();
              }}
              error={errors.courierId}
            />
          )}
          {!asksBranch && errors.branchId && (
            <p role="alert" className="text-sm text-bad">
              {errors.branchId}
            </p>
          )}
          {asksBranch && number === "" && (
            <BranchField
              {...(me.scope === "company" && { every: "الإدارة العامة" })}
              error={errors.branchId}
            />
          )}
          {kind && about !== "shipment" && number === "" && (
            <TextField
              label="القيمة، د.ع (اختياري)"
              key={kind}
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
            minLength={3}
            maxLength={1000}
            required
            error={errors.note}
          />
        </fieldset>
        {uncertain ? (
          <div className="grid gap-2">
            <p role="alert" className="text-sm">
              لم يصل تأكيد الحفظ. أعد إرسال البلاغ نفسه لتجنّب تسجيله مرتين. {save.error?.message}
            </p>
            <Button
              type="button"
              variant="gold"
              disabled={save.isPending}
              onClick={() => {
                if (save.variables && !save.isPending)
                  save.mutate(save.variables, { onSuccess: confirmed });
              }}
            >
              أعد إرسال البلاغ نفسه
            </Button>
            <Button
              type="button"
              disabled={save.isPending}
              onClick={() => {
                if (window.confirm("قد يكون البلاغ مسجلاً. أغلق وراجع القضايا قبل إرساله من جديد؟"))
                  onClose();
              }}
            >
              أغلق وتحقق لاحقاً
            </Button>
          </div>
        ) : (
          <FormActions
            save={save}
            label="أرسل البلاغ"
            disabled={locked || incomplete}
            {...(!locked && { onCancel: onClose })}
          />
        )}
      </form>
    </Dialog>
  );
}
