import type { TicketDetail } from "@dahab/shared";
import { ShipmentChangesPanel } from "@/features/changes/shipment-changes";

/** طلب تغيير وصل في تذكرة: يُنفذ من هنا، ويُرى هل أكده من بيده الشحنة */
export const TicketChanges = ({ ticket: { topic, number } }: { ticket: TicketDetail }) =>
  topic === "change" && number ? <ShipmentChangesPanel number={number} withAsk /> : null;
