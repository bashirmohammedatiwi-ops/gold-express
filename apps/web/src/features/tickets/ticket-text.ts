import {
  STATUS_LABELS,
  TICKET_OUTCOMES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Ticket,
  type TicketDetail,
} from "@dahab/shared";
import type { DotTone } from "@/components/ui";
import { formatDate, formatDeadline, formatMoment } from "@/lib/format";

export const isLate = ({ dueAt, closedAt, status }: Ticket): boolean =>
  status === "open" && !closedAt && dueAt !== null && new Date(dueAt) < new Date();

export function toneOf(ticket: Ticket): DotTone {
  if (ticket.closedAt) return ticket.rating === "bad" ? "bad" : "good";
  return isLate(ticket) || ticket.priority === "emergency" ? "bad" : "warn";
}

/** متى يحين الرد، أو على من الدور، أو كيف انتهت */
export function stateOf({ dueAt, status, closedAt }: Ticket): string {
  if (closedAt) return `أُغلقت ${formatMoment(closedAt)}`;
  return dueAt ? formatDeadline(dueAt, "تأخرت") : TICKET_STATUSES[status];
}

export const priorityOf = ({ priority }: Ticket): string | null =>
  priority === "normal" ? null : TICKET_PRIORITIES[priority].label;

export const endOf = ({ outcome }: TicketDetail): string | null =>
  outcome && TICKET_OUTCOMES[outcome];

/** جواب «أين الشحنة» من حالها الآن. يغيره الموظف كما يريد */
export function suggestedAnswer({ topic, shipment }: TicketDetail): string {
  if (!shipment || (topic !== "where_is" && topic !== "return")) return "";
  const { number, status, currentBranchName, nextBranchName, courierName, postponedTo } = shipment;
  const start = `الشحنة ${number}`;
  switch (status) {
    case "out_for_delivery":
      return [
        `${start} مع المندوب ${courierName ?? ""} في فرع ${currentBranchName}`.replace(/\s+/g, " "),
        postponedTo && `وموعدها ${formatDate(postponedTo)}`,
      ]
        .filter(Boolean)
        .join("، ");
    case "in_transit":
      return `${start} في الطريق من فرع ${currentBranchName} إلى فرع ${nextBranchName ?? "الوجهة"}.`;
    case "delivered":
    case "partially_delivered":
    case "returned":
      return `${start}: ${STATUS_LABELS[status]} ${formatMoment(shipment.changedAt)}.`;
    default:
      return `${start}: ${STATUS_LABELS[status]}، في فرع ${currentBranchName}.`;
  }
}
