"use client";

import { OPERATIONS, type Operation, type Shipment } from "@dahab/shared";
import { useState } from "react";
import { Button, Panel, PanelTitle } from "@/components/ui";
import { TakeBackDialog } from "@/features/amounts/take-back-dialog";
import { ShipmentCalls } from "@/features/follow-ups/shipment-calls";
import { OperationDialog } from "./operation-dialog";

const DANGEROUS: readonly Operation[] = ["cancel", "declare_lost"];

/** ما يسمح به السيرفر لهذا المستخدم على هذه الشحنة الآن */
export function OperationsPanel({ shipment }: { shipment: Shipment }) {
  const [operation, setOperation] = useState<Operation>();
  const [takesBack, setTakesBack] = useState(false);
  // من يصحح تسليمها يرجع قطعة منها. والتي رجع منها شيء لا يرجع منها ثانية
  const mayTakeBack =
    shipment.status === "delivered" &&
    shipment.operations.some((code) => code === "correct_delivery" || code === "cancel_delivery");
  const isDangerous = (code: Operation) => DANGEROUS.includes(code);
  const buttonOf = (code: Operation) => (
    <Button
      key={code}
      variant={isDangerous(code) ? "danger" : "secondary"}
      onClick={() => setOperation(code)}
    >
      {OPERATIONS[code].label}
    </Button>
  );
  return (
    <Panel>
      <PanelTitle>المسموح لك الآن</PanelTitle>
      <div className="flex flex-wrap gap-2.5 px-5 pb-5 *:flex-1 *:basis-40 [&>button]:whitespace-normal">
        {shipment.operations.filter((code) => !isDangerous(code)).map(buttonOf)}
        {mayTakeBack && (
          <Button variant="secondary" onClick={() => setTakesBack(true)}>
            أرجع الزبون قطعة
          </Button>
        )}
        <ShipmentCalls shipment={shipment} />
        {shipment.operations.filter(isDangerous).map(buttonOf)}
        {shipment.operations.length === 0 && (
          <p className="text-muted">
            لا توجد عملية لدورك في هذه الحالة. المخزن والمندوب يحركانها بالمسح.
          </p>
        )}
      </div>
      {takesBack && <TakeBackDialog shipment={shipment} onClose={() => setTakesBack(false)} />}
      {operation && (
        <OperationDialog
          number={shipment.number}
          operation={operation}
          onClose={() => setOperation(undefined)}
        />
      )}
    </Panel>
  );
}
