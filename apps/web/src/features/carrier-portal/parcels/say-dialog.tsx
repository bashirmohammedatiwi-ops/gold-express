"use client";

import {
  addDays,
  CARRIER_POSTPONE_DAYS,
  FAILURE_REASONS,
  type FailureReason,
  PORTAL_REASONS,
  PORTAL_SAYINGS,
  type PortalParcel,
  type PortalSaid,
  type PortalSaying,
  sayingsAt,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import { RadioCards } from "@/components/radio-cards";
import {
  AmountField,
  CheckLine,
  DateField,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatMoney, isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

export const reasonText = (reason: string): string =>
  FAILURE_REASONS[reason as FailureReason] ?? reason;

/** ما يتبع كل اختيار. ما اسمه يكفي لا شرح له */
const ABOUT: Partial<Record<PortalSaying, string>> = {
  failed: "تبقى عندكم لمحاولة ثانية",
  postponed: "طلب الزبون يوماً آخر",
  partial: "ودفع أقل من مبلغها",
  returning: "تعيدونها إلى فرعنا، ولا تُحاوَل ثانية",
  returned: "سلّمتموها إلى فرعنا. تنتهي حين نستلمها",
  lost: "نتصل بكم ونتفق على ثمنها",
};

/** ما حدث للشحنة، ومع كل خبر ما يلزمه وحده. first لمن ضغط زر الخبر نفسه */
export function SayDialog({
  parcel,
  first,
  onSaid,
  onClose,
}: {
  parcel: PortalParcel;
  first?: PortalSaying | undefined;
  /** message: وصل ولم يُطبَّق بعد، ولماذا */
  onSaid: (message: string | null) => void;
  onClose: () => void;
}) {
  const { number, cod, place, customer } = parcel;
  const [saying, setSaying] = useState(first);
  const [isOther, setOther] = useState(false);
  // يبقى نفسه إذا أُعيد الضغط بعد انقطاع، فلا يُسجل الخبر مرتين
  const [requestId] = useState(() => crypto.randomUUID());
  const save = useSave((said: object) =>
    api<PortalSaid>(`/carrier-app/parcels/${number}/say`, {
      ...{ method: "POST", body: { requestId, saying, ...said } },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={first ? PORTAL_SAYINGS[first] : "ماذا حدث؟"}
      description={[`الشحنة ${number}`, customer?.name].filter(Boolean).join("، ")}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { amount, reason, postponedTo, note } = formObject(event);
          save.mutate(
            {
              ...{ reason: reason || null, postponedTo: postponedTo || null, note },
              amount: numberOrNull(amount),
            },
            { onSuccess: ({ message }) => onSaid(message) },
          );
        }}
      >
        {!first && (
          <RadioCards
            title="ماذا حدث؟"
            name="saying"
            options={sayingsAt(place, parcel).map((value) => ({
              ...{ value, label: PORTAL_SAYINGS[value] },
              ...(ABOUT[value] && { about: ABOUT[value] }),
            }))}
            chosen={saying}
            onChoose={setSaying}
            error={errors.saying}
          />
        )}
        {first && ABOUT[first] && <p className="text-muted">{ABOUT[first]}.</p>}
        {saying === "delivered" && cod > 0 && (
          <>
            {!isOther && (
              <p>
                قبضتم من الزبون <b className="tabular-nums">{formatMoney(cod)}</b> كاملة.
              </p>
            )}
            <CheckLine checked={isOther} onChange={setOther}>
              قبضنا غير هذا المبلغ
            </CheckLine>
          </>
        )}
        {(saying === "partial" || (saying === "delivered" && isOther)) && (
          <AmountField
            label="كم قبضتم؟ (د.ع)"
            name="amount"
            min={0}
            required
            hint={`مبلغها ${formatMoney(cod)}. الأقل منه نسأل عنه التاجر`}
            error={errors.amount}
          />
        )}
        {saying === "failed" && (
          <SelectField label="لماذا؟" name="reason" required defaultValue="" error={errors.reason}>
            <ChooseOption />
            {PORTAL_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {FAILURE_REASONS[reason]}
              </option>
            ))}
          </SelectField>
        )}
        {saying === "postponed" && (
          <DateField
            label="إلى أي يوم؟"
            name="postponedTo"
            min={isoDate()}
            max={addDays(isoDate(), CARRIER_POSTPONE_DAYS)}
            defaultValue={isoDate(1)}
            required
            error={errors.postponedTo}
          />
        )}
        {saying && (
          <TextArea
            label={saying === "partial" ? "ماذا أخذ، وماذا أعاد؟" : "ملاحظة"}
            name="note"
            maxLength={300}
            rows={2}
            error={errors.note}
          />
        )}
        {saying === "lost" && (
          <Notice tone="warn">بعدها لا تُسجل من هنا. إذا وجدتموها فاتصلوا بنا.</Notice>
        )}
        <FormActions save={save} label="سجّله" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
