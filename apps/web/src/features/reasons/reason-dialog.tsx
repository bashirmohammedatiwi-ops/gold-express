"use client";

import {
  FAILURE_REASONS,
  mayActAlone,
  REASON_ACTION_CODES,
  REASON_ACTIONS,
  REASON_LIMITS,
  type Reason,
  type ReasonAction,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { RadioCards } from "@/components/radio-cards";
import {
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import type { ReasonTarget } from "./reasons-panel";

export function ReasonDialog({ target, onClose }: { target: ReasonTarget; onClose: () => void }) {
  if ("change" in target) return <ChangeReason reason={target.change} onClose={onClose} />;
  return <AddReason target={target} onClose={onClose} />;
}

function AddReason({
  target,
  onClose,
}: {
  target: Exclude<ReasonTarget, { change: Reason }>;
  onClose: () => void;
}) {
  const save = useSave((body: object) => api("/reasons", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const parent = "under" in target ? target.under : null;
  const under = parent ? "reason" : "add" in target ? target.add : "failure";
  return (
    <Dialog
      title={parent ? `تفصيل تحت «${parent.label}»` : "سبب جديد"}
      {...(parent && { description: "يسأل عنه التطبيق بعد اختيار السبب، ويُعامل مثله" })}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(
            { under, ...formObject(event), ...(parent && { parentId: parent.id }) },
            { onSuccess: onClose },
          )
        }
      >
        <LabelField error={errors.label} />
        {under === "failure" && (
          <SelectField
            label="يُعامل مثل"
            name="code"
            defaultValue=""
            required
            hint="به نعرف المتابعة والقضية، ولا يتغير بعد إضافته"
            error={errors.code}
          >
            <ChooseOption />
            <LabelOptions labels={FAILURE_REASONS} />
          </SelectField>
        )}
        <FormActions save={save} label="أضف" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function ChangeReason({ reason, onClose }: { reason: Reason; onClose: () => void }) {
  const [isActive, setActive] = useState(reason.isActive);
  const [action, setAction] = useState<ReasonAction>(reason.action);
  const save = useSave((body: object) =>
    api(`/reasons/${reason.id}`, { method: "PUT", body: { ...body } }),
  );
  const errors = fieldErrors(save.error);
  const { waitHours, times } = reason;
  return (
    <Dialog title={`تعديل «${reason.label}»`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const fields = formObject(event);
          save.mutate(
            {
              ...{ label: fields.label, isActive, action },
              waitHours: Number(fields.waitHours ?? waitHours),
              times: Number(fields.times ?? times),
            },
            { onSuccess: onClose },
          );
        }}
      >
        <LabelField defaultValue={reason.label} error={errors.label} />
        <CheckLine checked={isActive} onChange={setActive}>
          يظهر للمندوب والموظف
        </CheckLine>
        {reason.parentId === null && mayActAlone(reason.code) && (
          <RadioCards
            title="ماذا يحدث بعده؟"
            name="action"
            options={REASON_ACTION_CODES.map((value) => ({ value, label: REASON_ACTIONS[value] }))}
            chosen={action}
            onChoose={setAction}
            error={errors.action}
          />
        )}
        {action === "retry" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="بعد كم ساعة"
              name="waitHours"
              type="number"
              min={0}
              max={REASON_LIMITS.waitHours}
              required
              defaultValue={waitHours}
              hint="من ساعات دوام الفرع"
              error={errors.waitHours}
            />
            <TextField
              label="كم مرة"
              name="times"
              type="number"
              min={1}
              max={REASON_LIMITS.times}
              required
              defaultValue={times}
              hint="بعدها يتصل موظف المتابعة"
              error={errors.times}
            />
          </div>
        )}
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

const LabelField = (props: { defaultValue?: string; error: string | undefined }) => (
  <TextField label="الاسم" name="label" maxLength={REASON_LIMITS.label} required {...props} />
);
