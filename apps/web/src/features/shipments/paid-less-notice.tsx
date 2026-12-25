import type { Shipment } from "@dahab/shared";
import { Notice } from "@/components/ui";

export function PaidLessNotice({ shipment }: { shipment: Shipment }) {
  if (shipment.fee === null || shipment.codAmount === 0 || shipment.codAmount >= shipment.fee) {
    return null;
  }
  return <Notice tone="warn">المبلغ أقل من أجرة التوصيل. تأكد منه مع التاجر.</Notice>;
}
