"use client";

import type { ParcelChoice } from "@dahab/shared";
import { Button, Dialog } from "@/components/ui";

/** رقم على أكثر من شحنة: رقمنا، أو رقم قديم، أو وصل تاجر. يُعرف ما في اليد من الاسم المكتوب عليها */
export function ParcelChoiceDialog({
  choices,
  onPick,
  onClose,
}: {
  choices: ParcelChoice[];
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title="أيها أمامك؟"
      description="الرقم لأكثر من شحنة. اقرأ الاسم على الملصق."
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
      </div>
    </Dialog>
  );
}
