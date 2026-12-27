"use client";

import type { ParcelChoice } from "@dahab/shared";
import { Button, Dialog } from "@/components/ui";

/**
 * رقم على أكثر من شحنة: رقمنا، أو رقم قديم، أو وصل تاجر. يُعرف ما في اليد من الاسم المكتوب عليها.
 * وواحدة وحدها في فرع يعمل بنظامين: وصل قد يكون ملصقاً قديماً، فيُقارن اسمه قبل أن تتحرك.
 */
export function ParcelChoiceDialog({
  choices,
  onPick,
  onClose,
}: {
  choices: ParcelChoice[];
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const isOne = choices.length === 1;
  return (
    <Dialog
      title={isOne ? "هل هذه هي التي أمامك؟" : "أيها أمامك؟"}
      description={
        isOne
          ? "مسحت رقم وصل، وليس ملصقنا. إذا اختلف الاسم فهي من شحنات النظام القديم."
          : "الرقم لأكثر من شحنة. اقرأ الاسم على الملصق."
      }
      onClose={onClose}
    >
      <div className="grid gap-3">
        {choices.map(({ code, number, recipientName, merchantName, branchName }) => (
          <Button
            key={code}
            variant="secondary"
            onClick={() => {
              onClose();
              onPick(code);
            }}
          >
            {branchName
              ? `شحنة ${branchName}`
              : `${recipientName ?? "بلا اسم"}، من ${merchantName}`}
            <bdi className="text-muted tabular-nums">{number}</bdi>
          </Button>
        ))}
        {isOne && (
          <Button variant="quiet" onClick={onClose}>
            لا، هي من القديم
          </Button>
        )}
      </div>
    </Dialog>
  );
}
