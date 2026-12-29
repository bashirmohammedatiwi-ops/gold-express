"use client";

import { OLD_KEY_HOURS } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import { Dialog, FormActions } from "@/components/ui";
import { formObject } from "@/lib/form";

const REASONS = [
  {
    value: "usual",
    label: "تبديل عادي",
    about: `القديم يعمل معه ${OLD_KEY_HOURS} ساعة، فلا يتوقف نظامك`,
  },
  {
    value: "exposed",
    label: "عرفه غيري",
    about: "القديم ينتهي الآن. يتوقف نظامك حتى تضع الجديد فيه",
  },
] as const;

/** السبب يقرر متى ينتهي القديم، فيُسأل عنه قبل التبديل */
export function ReplaceDialog({
  what,
  save,
  children,
  onReplace,
  onClose,
}: {
  /** «المفتاح» أو «السر» */
  what: string;
  save: { error: Error | null; isPending: boolean };
  /** خانة الرمز بعد أن يُرسل */
  children?: ReactNode;
  onReplace: (isExposed: boolean, code: string | undefined) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"]>("usual");
  return (
    <Dialog title={`لماذا تبدّل ${what}؟`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => onReplace(reason === "exposed", formObject(event).code)}
      >
        <RadioCards
          title="السبب"
          name="reason"
          options={REASONS}
          chosen={reason}
          onChoose={setReason}
          error={undefined}
        />
        {children}
        <FormActions save={save} label={`بدّل ${what}`} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
