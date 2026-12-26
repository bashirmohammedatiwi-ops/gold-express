"use client";

import { CHANGE_TROUBLES, CHANGES, type ShipmentChange, troublesAt } from "@dahab/shared";
import { ChooseOption } from "@/components/choices";
import { ChoiceNoteDialog, NoteDialog } from "@/components/note-dialog";
import { SelectField } from "@/components/ui";

export type AnswerQuestion = "seen" | "trouble";

/** جواب يحتاج كتابة: ما قاله من بيده الشحنة في المكالمة، أو لماذا تعذر */
export function AnswerDialog({
  change,
  question,
  onClose,
}: {
  change: ShipmentChange;
  question: AnswerQuestion;
  onClose: () => void;
}) {
  const { id, kind, number, holderName, place, mayAnswer, status } = change;
  const about = {
    path: `/changes/${id}/answer`,
    description: `${CHANGES[kind]}، الشحنة ${number}`,
    onClose,
  };
  if (question === "seen") {
    const isStuck = status === "stuck";
    return (
      <NoteDialog
        {...about}
        title={isStuck ? "وصل الجواب" : "أكده في مكالمة"}
        label={isStuck ? "ماذا قال صاحبها؟" : `ماذا قال ${holderName ?? "المخزن"}؟`}
        action={isStuck ? "تكمل على القيمة الجديدة" : "أكد التغيير"}
        body={{ trouble: null }}
      />
    );
  }
  return (
    <ChoiceNoteDialog
      {...about}
      title="تعذر التغيير"
      question={mayAnswer === "self" ? "تفاصيل (اختياري)" : "ماذا قال في المكالمة؟"}
      noteIsOptional={mayAnswer === "self"}
      action="احفظ السبب"
      body={{}}
    >
      {(errors) => (
        <SelectField
          label="السبب"
          name="trouble"
          required
          defaultValue=""
          hint="إذا كان عند الزبون الآن تبقى القيمة القديمة. وإذا لم تكن معه تُفتح قضية فقدان. وغير ذلك تنتظر الشحنة جواباً"
          error={errors.trouble}
        >
          <ChooseOption />
          {troublesAt(place).map((code) => (
            <option key={code} value={code}>
              {CHANGE_TROUBLES[code].label}
            </option>
          ))}
        </SelectField>
      )}
    </ChoiceNoteDialog>
  );
}
