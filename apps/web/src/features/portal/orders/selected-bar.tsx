"use client";

import { counted, LABELS_BY_NUMBER, type OwnShipmentSummary } from "@dahab/shared";
import { X } from "lucide-react";
import { Button, FormError, StickyBar } from "@/components/ui";
import { useHoldBack } from "./hold-back";
import { PrintLabels } from "./print-labels";

/** ما يُفعل بما حدده مما عنده: طباعة ملصقاتها، وإبقاؤها أو إعادتها للمندوب */
export function SelectedBar({
  orders,
  onDone,
}: {
  orders: readonly OwnShipmentSummary[];
  onDone: () => void;
}) {
  const hold = useHoldBack();
  if (orders.length === 0) return null;
  const numbers = orders.map(({ number }) => number);
  const areHeld = orders.every(({ isHeldBack }) => isHeldBack);
  return (
    <>
      <FormError error={hold.error} />
      <StickyBar
        stick="sticky bottom-3 max-lg:bottom-18"
        className="on-blue z-20 flex flex-wrap items-center gap-2.5 rounded-panel bg-hero p-3 ps-5"
      >
        <p role="status" className="me-auto font-bold">
          حددت {counted(orders.length, "request", "object")}
          {orders.length > LABELS_BY_NUMBER && (
            <span className="block text-xs font-normal">
              {LABELS_BY_NUMBER} كحد أقصى في المرة. ألغِ بعضها
            </span>
          )}
        </p>
        <PrintLabels
          numbers={numbers}
          variant="primary"
          disabled={orders.length > LABELS_BY_NUMBER}
          onPrinted={onDone}
        >
          اطبع ملصقاتها
        </PrintLabels>
        <Button
          variant="secondary"
          busy={hold.isPending}
          onClick={() => hold.mutate({ numbers, isHeldBack: !areHeld }, { onSuccess: onDone })}
        >
          {areHeld ? "أعدها للمندوب" : "أبقها عندي"}
        </Button>
        <Button variant="quiet" aria-label="ألغِ تحديدها كلها" onClick={onDone} className="px-3!">
          <X aria-hidden className="size-5" />
        </Button>
      </StickyBar>
    </>
  );
}
