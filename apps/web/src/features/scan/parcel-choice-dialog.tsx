"use client";

import type { ParcelChoice } from "@dahab/shared";
import { Button, Dialog } from "@/components/ui";

/** ملصق قديم رقمه مثل رقم من أرقامنا. لا يُعرف أيهما في اليد إلا من الاسم المكتوب عليها */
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
      title="أيهما أمامك؟"
      description="الرقم لشحنتين. اقرأ الاسم على الملصق."
      onClose={onClose}
    >
      <div className="grid gap-3">
        {choices.map(({ code, number, recipientName, merchantName }) => (
          <Button
            key={code}
            variant="secondary"
            onClick={() => {
              onClose();
              onPick(code);
            }}
          >
            {recipientName ?? "بلا اسم"}، من {merchantName}
            <bdi className="text-muted tabular-nums">{number}</bdi>
          </Button>
        ))}
      </div>
    </Dialog>
  );
}
