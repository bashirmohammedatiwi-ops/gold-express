"use client";

import {
  type CaseOpening,
  DOUBT_LIMIT,
  OPENING_DECISION_LABELS,
  type OpeningDecision,
  objectionDifference,
} from "@dahab/shared";
import clsx from "clsx";
import type { ReactNode } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { AmountField } from "@/features/openings/amount-dialog";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { LabelFields, labelOf } from "./label-fields";

type Fields = Record<string, string>;

/** ماذا يحدث للمال بعد كل قرار */
const EFFECTS: Record<OpeningDecision, string> = {
  objection: "ما تقبله يدخل رصيده الآن، وما ترفضه يبقى كما في الكشف. وتُغلق القضية.",
  delivered: "يتحرر سطرها في رصيده كما هو، وتُغلق القضية.",
  never_delivered:
    "يسقط سطرها من رصيده، وتدخل المخزن برقمها القديم لتُسلّم. ونقدها أمانة لمن دفعه، إلا ما نقص من الصندوق.",
  not_paid: "يُدفع ثمنها للتاجر كالمعتاد، وتُغلق القضية.",
  was_paid: "يُخصم ثمنها من رصيده، فلا يُدفع له مرتين. وتُغلق القضية.",
};

/** الزر يقول ما سيحدث بعده */
const CONFIRM: Record<OpeningDecision, string> = {
  objection: "سجّل ما قبلته",
  delivered: "أثبت تسليمها",
  never_delivered: "أدخلها المخزن",
  not_paid: "ادفع ثمنها له",
  was_paid: "اخصمها من رصيده",
};

export function OpeningDecisionDialog({
  caseId,
  opening,
  decision,
  onClose,
}: {
  caseId: number;
  opening: CaseOpening;
  decision: OpeningDecision;
  onClose: () => void;
}) {
  const save = useSave((fields: Fields) =>
    api(`/cases/${caseId}/opening-decision`, {
      method: "POST",
      body: { decision, note: fields.note, ...detailsOf(decision, fields, opening) },
    }),
  );
  const errors = fieldErrors(save.error);
  // وحده يُكتب معه ملصق القطعة كاملاً
  const entersStore = decision === "never_delivered";
  return (
    <Dialog title={OPENING_DECISION_LABELS[decision]} onClose={onClose} wide={entersStore}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className={clsx("grid gap-4", entersStore && "sm:grid-cols-2")}
      >
        <div className="col-span-full">
          <Notice tone="neutral">{EFFECTS[decision]}</Notice>
        </div>
        <Details decision={decision} opening={opening} errors={errors} />
        <div className="col-span-full">
          <TextArea label="السبب" name="note" required error={errors.note} />
        </div>
        <FormActions save={save} label={CONFIRM[decision]} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

const acceptedName = (id: number) => `accepted-${id}`;

function detailsOf(decision: OpeningDecision, fields: Fields, { objections }: CaseOpening): object {
  switch (decision) {
    case "objection":
      return {
        document: fields.document || null,
        accepted: objections.map(({ id, written, said }) => {
          const amount = Number(fields[acceptedName(id)]);
          // يُكتب موجباً، وإشارته من اعتراضه
          return {
            objectionId: id,
            amount: objectionDifference(written, said) < 0 ? 0 - amount : amount,
          };
        }),
      };
    case "never_delivered":
      return {
        boxOwnerId: fields.boxOwnerId,
        missing: Number(fields.missing),
        shipment: labelOf(fields),
      };
    case "was_paid":
      return { document: fields.document };
    default:
      return {};
  }
}

function Details({
  decision,
  opening: { objections, parcel, boxes, merchantId },
  errors,
}: {
  decision: OpeningDecision;
  opening: CaseOpening;
  errors: Record<string, string>;
}): ReactNode {
  switch (decision) {
    case "objection":
      return (
        <>
          {objections.map(({ id, label, written, said }) => {
            const difference = Math.abs(objectionDifference(written, said));
            return (
              <AmountField
                key={id}
                label={`كم تقبل من «${label}»؟`}
                name={acceptedName(id)}
                min={0}
                max={difference}
                defaultValue={difference}
                hint={`الخلاف ${formatNumber(difference)} د.ع. اكتب صفراً لترفضه`}
              />
            );
          })}
          {errors.accepted && <Notice tone="bad">{errors.accepted}</Notice>}
          <TextField
            label="رقم الوثيقة (اختياري)"
            name="document"
            hint={`بلا وثيقة الشك لصالحه حتى ${formatNumber(DOUBT_LIMIT)} د.ع لكل اعتراضاته، وفوقها يقرر المدير العام`}
            error={errors.document}
          />
        </>
      );
    case "never_delivered":
      return (
        <>
          <SelectField
            label="صندوق من فيه نقدها؟"
            name="boxOwnerId"
            required
            defaultValue=""
            error={errors.boxOwnerId}
          >
            <ChooseOption />
            <NamedOptions items={boxes} />
          </SelectField>
          <AmountField
            label="كم نقص من الصندوق بسببها، د.ع"
            name="missing"
            min={0}
            max={parcel?.cash}
            defaultValue={0}
            hint="صفر إذا كان نقدها كله في الصندوق"
            error={errors.missing}
          />
          <LabelFields merchantId={merchantId} errors={errors} />
        </>
      );
    case "was_paid":
      return (
        <TextField
          label="رقم الوثيقة التي تثبت الدفع"
          name="document"
          required
          error={errors.document}
        />
      );
    default:
      return null;
  }
}
