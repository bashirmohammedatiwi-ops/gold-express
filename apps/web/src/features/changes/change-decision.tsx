"use client";

import { CHANGES, type ShipmentChange } from "@dahab/shared";
import { NoteDialog } from "@/components/note-dialog";

/** ما طلبه التاجر من تطبيقه ولا يُنفذ بطلبه وحده. ما يُكتب هنا يبقى في تذكرته */
export function DecisionDialog({
  change: { id, kind, number, merchantName },
  accept,
  onClose,
}: {
  change: ShipmentChange;
  accept: boolean;
  onClose: () => void;
}) {
  return (
    <NoteDialog
      path={`/changes/${id}/decision`}
      title={accept ? "قبول التغيير" : "رفض التغيير"}
      description={`${CHANGES[kind]}، الشحنة ${number}، ${merchantName}`}
      label={accept ? "ما الذي تأكدت منه، ومع من؟" : "لماذا؟ يقرؤه التاجر"}
      action={accept ? "اقبله ونفّذه" : "أخبر التاجر"}
      body={{ accept }}
      onClose={onClose}
    />
  );
}
