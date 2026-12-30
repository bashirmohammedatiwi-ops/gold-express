import {
  counted,
  FINAL_STATUSES,
  GOVERNORATES,
  LATE_HOURS,
  type ListedShipment,
  moneyText,
  reasonShown,
  type ShipmentColumn,
  type ShipmentSummary,
  shipmentHolder,
  turnOf,
} from "@dahab/shared";
import type { ReactNode } from "react";
import { amountText, formatDate, formatMoment, formatNumber } from "@/lib/format";
import { StatusBadge } from "./journey";

const HOUR = 3_600_000;
const NoArea = () => <span className="text-bad">بلا منطقة</span>;
const Code = ({ children }: { children: string | number | null }) =>
  children && (
    <bdi dir="ltr" className="tabular-nums">
      {children}
    </bdi>
  );

export const isLate = (s: ShipmentSummary): boolean =>
  !FINAL_STATUSES.includes(s.status) &&
  Date.now() - Date.parse(s.statusChangedAt) > LATE_HOURS * HOUR;

function Idle({ shipment: s }: { shipment: ShipmentSummary }) {
  if (FINAL_STATUSES.includes(s.status)) return null;
  const hours = Math.floor((Date.now() - Date.parse(s.statusChangedAt)) / HOUR);
  if (hours < 24)
    return <span className="text-muted">{hours < 1 ? "أقل من ساعة" : counted(hours, "hour")}</span>;
  const days = Math.floor(hours / 24);
  return <span className="font-semibold text-bad">{counted(days, "day")}</span>;
}

function net({ codAmount, fee }: ShipmentSummary): ReactNode {
  if (codAmount === null) return amountText(null);
  return fee === null ? <NoArea /> : formatNumber(codAmount - fee);
}

/** خلية كل عمود يُختار. اسمه من المشترك، وقيمته في الملف من shipment-list-file.ts */
export const COLUMN_CELLS: Record<ShipmentColumn, (s: ListedShipment) => ReactNode> = {
  merchant: (s) => s.merchantName,
  store: (s) => s.storeName,
  phone: (s) => <Code>{s.recipientPhone}</Code>,
  governorate: (s) => GOVERNORATES[s.governorate],
  area: (s) => s.areaName ?? <NoArea />,
  origin: (s) => s.originBranchName,
  destination: (s) => s.destinationBranchName,
  place: (s) => s.currentBranchName,
  status: (s) => <StatusBadge status={s.status} direction={s.direction} />,
  direction: (s) => (s.direction === "return" ? "راجعة" : "للزبون"),
  holder: shipmentHolder,
  turn: turnOf,
  courier: (s) => s.courierName,
  attempts: (s) => s.attempts > 0 && formatNumber(s.attempts),
  reason: reasonShown,
  postponed: (s) => s.postponedTo && formatDate(s.postponedTo),
  idle: (s) => <Idle shipment={s} />,
  moved: (s) => formatMoment(s.statusChangedAt),
  created: (s) => formatMoment(s.createdAt),
  stored: (s) => s.storedAt && formatMoment(s.storedAt),
  amount: (s) => <b className="font-semibold tabular-nums">{amountText(s.codAmount)}</b>,
  fee: (s) => (s.fee === null ? <NoArea /> : formatNumber(s.fee)),
  net,
  money: (s) => moneyText(s.money),
  closing: (s) => <Code>{s.money.closingId}</Code>,
  payout: (s) => <Code>{s.money.payoutId}</Code>,
  trip: (s) => <Code>{s.tripId}</Code>,
  pieces: (s) => formatNumber(s.pieces),
  reference: (s) => <Code>{s.reference}</Code>,
  oldNumber: (s) => <Code>{s.oldNumber}</Code>,
};
