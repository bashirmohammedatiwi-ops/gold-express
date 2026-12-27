"use client";

import {
  OFFICIAL_FEE_KINDS,
  type OfficialFee,
  type OfficialFeeKind,
  officialFeeRate,
} from "@dahab/shared";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  More,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

export function NewFeeDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<OfficialFeeKind>("per_shipment");
  const isPercent = kind === "percent";
  const save = useSave(({ value, ...rest }: Record<string, string>) =>
    api("/official-fees", { method: "POST", body: { ...rest, value: Number(value) } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="رسم جديد"
      description="يُحسب على كل شحنة سُلّمت من يومه الأول، ولو كان قبل اليوم"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <TextField label="اسم الرسم" name="name" required error={errors.name} />
        </div>
        <SelectField
          label="كيف يُحسب"
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as OfficialFeeKind)}
          error={errors.kind}
        >
          <LabelOptions labels={OFFICIAL_FEE_KINDS} />
        </SelectField>
        <TextField
          label={isPercent ? "النسبة من مئة" : "المبلغ عن الشحنة (د.ع)"}
          name="value"
          type="number"
          inputMode={isPercent ? "decimal" : "numeric"}
          step={isPercent ? 0.01 : 1}
          dir="ltr"
          required
          error={errors.value}
        />
        <TextField
          label="من يوم"
          name="startsOn"
          type="date"
          defaultValue={isoDate()}
          required
          error={errors.startsOn}
        />
        <FormActions save={save} label="أضف الرسم" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** الرقم لا يُعدَّل مكانه: ينتهي القديم ويُضاف الجديد، فتبقى الأشهر الماضية كما كانت */
export function EndFeeDialog({ fee, onClose }: { fee: OfficialFee; onClose: () => void }) {
  const end = useSave((body: object) =>
    api(`/official-fees/${fee.id}/end`, { method: "POST", body }),
  );
  const remove = useSave(() => api(`/official-fees/${fee.id}`, { method: "DELETE" }));
  const isEnded = fee.endsOn !== null;
  return (
    <Dialog title={fee.name} description={officialFeeRate(fee)} onClose={onClose}>
      <div className="grid gap-4">
        {!isEnded && (
          <form
            onSubmit={(event) => end.mutate(formObject(event), { onSuccess: onClose })}
            className="grid gap-4"
          >
            <TextField
              label="آخر يوم يسري فيه"
              hint="إذا تغيّر رقمه فأنهِه هنا، ثم أضف رسماً جديداً من اليوم التالي"
              name="endsOn"
              type="date"
              min={fee.startsOn}
              defaultValue={isoDate()}
              required
              error={fieldErrors(end.error).endsOn}
            />
            <FormActions save={end} label="أنهِ الرسم" onCancel={onClose} />
          </form>
        )}
        <More label="كُتب خطأ؟">
          <p>حذفه يخرجه من حساب الأشهر كلها، ويبقى في سجل التغييرات.</p>
          <FormError error={remove.error} />
          <Button
            variant="danger"
            busy={remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: onClose })}
          >
            احذف الرسم
          </Button>
        </More>
      </div>
    </Dialog>
  );
}
