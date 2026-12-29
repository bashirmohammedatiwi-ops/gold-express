/** أعمدة ملف الشحنات وفلاتره. أسماؤها من المشترك، فهي نفسها في الشاشة */
import {
  FAILURE_REASONS,
  FINAL_STATUSES,
  formatDate,
  GOVERNORATES,
  type ListedShipment,
  moneyText,
  type NamedThing,
  NO_ONE,
  SHIPMENT_COLUMN_CODES,
  SHIPMENT_COLUMNS,
  SHIPMENT_CONDITIONS,
  SHIPMENT_FILTER_KEYS,
  type ShipmentColumn,
  type ShipmentFilters,
  STATUS_LABELS,
  shipmentHolder,
  turnOf,
} from "@dahab/shared";
import { type Column, UNTIL_COUNTED } from "../../exports/document.ts";
import { type Filter, named, searched } from "../../exports/filters.ts";

type Drawn = Omit<Column<ListedShipment>, "label">;

const DAY = 86_400_000;
const NO_AREA = "بلا منطقة";
/** ما للتاجر منها. لا يُعرف قبل المنطقة، ولا قبل العدّ */
const netOf = ({ codAmount, fee }: ListedShipment) => {
  if (codAmount === null) return UNTIL_COUNTED;
  return fee === null ? NO_AREA : codAmount - fee;
};

const numbered = (id: number | null) => id && String(id);

const DRAWN: Record<ShipmentColumn, Drawn> = {
  merchant: { value: (s) => s.merchantName },
  store: { value: (s) => s.storeName },
  phone: { kind: "code", value: (s) => s.recipientPhone },
  governorate: { width: 12, value: (s) => GOVERNORATES[s.governorate] },
  area: { width: 15, value: (s) => s.areaName ?? NO_AREA },
  origin: { value: (s) => s.originBranchName },
  destination: { value: (s) => s.destinationBranchName },
  place: { value: (s) => s.currentBranchName },
  status: { width: 17, value: (s) => STATUS_LABELS[s.status] },
  direction: { width: 10, value: (s) => (s.direction === "return" ? "راجعة" : "للزبون") },
  holder: { value: shipmentHolder },
  turn: { width: 28, value: turnOf },
  courier: { value: (s) => s.courierName },
  attempts: { kind: "number", value: (s) => s.attempts },
  reason: { value: (s) => s.failureReason && FAILURE_REASONS[s.failureReason] },
  postponed: { value: (s) => s.postponedTo && formatDate(s.postponedTo) },
  idle: {
    kind: "number",
    value: (s) =>
      FINAL_STATUSES.includes(s.status)
        ? null
        : Math.floor((Date.now() - Date.parse(s.statusChangedAt)) / DAY),
  },
  moved: { kind: "moment", value: (s) => s.statusChangedAt },
  created: { kind: "moment", value: (s) => s.createdAt },
  stored: { kind: "moment", value: (s) => s.storedAt },
  amount: { kind: "number", value: (s) => s.codAmount ?? UNTIL_COUNTED, total: true },
  fee: { kind: "number", value: (s) => s.fee ?? NO_AREA, total: true },
  net: { kind: "number", value: netOf, total: true },
  money: { width: 24, value: (s) => moneyText(s.money) },
  closing: { kind: "code", value: (s) => numbered(s.money.closingId) },
  payout: { kind: "code", value: (s) => numbered(s.money.payoutId) },
  trip: { kind: "code", value: (s) => numbered(s.tripId) },
  pieces: { kind: "number", value: (s) => s.pieces },
  reference: { kind: "code", value: (s) => s.reference },
  oldNumber: { kind: "code", value: (s) => s.oldNumber },
};

const NUMBER: Column<ListedShipment> = {
  label: "رقم الشحنة",
  kind: "code",
  value: (s) => s.number,
};
const CUSTOMER: Column<ListedShipment> = { label: "الزبون", value: (s) => s.recipientName };
const column = (code: ShipmentColumn, excelOnly: boolean): Column<ListedShipment> => ({
  label: SHIPMENT_COLUMNS[code],
  ...DRAWN[code],
  excelOnly,
});

/** ما يتسع له عرض الورقة إذا لم يختر أعمدة */
const ON_PAPER: readonly ShipmentColumn[] = [
  ...(["merchant", "phone", "governorate", "area", "amount", "status", "holder", "moved"] as const),
];
/** بلا اختيار: كل الأعمدة في Excel */
export const ALL_COLUMNS: Column<ListedShipment>[] = [
  NUMBER,
  CUSTOMER,
  ...SHIPMENT_COLUMN_CODES.map((code) => column(code, !ON_PAPER.includes(code))),
];
/** ما اختاره بترتيبه. الورقة تأخذ أولها، وExcel يأخذها كلها */
export const chosenColumns = (codes: readonly ShipmentColumn[]): Column<ListedShipment>[] => [
  NUMBER,
  CUSTOMER,
  ...codes.map((code, i) => column(code, i >= ON_PAPER.length)),
];

const REFERENCES: Record<NamedThing, Parameters<typeof named>[0]> = {
  ...{ branch: "branch", region: "region", station: "station", merchant: "merchant" },
  ...{ store: "store", courier: "user", lastCourier: "user", staff: "user" },
};
export const describeConditions = (filters: ShipmentFilters): Filter[] =>
  SHIPMENT_FILTER_KEYS.flatMap((key): Filter[] => {
    const value = filters[key];
    // false في الرابط لا تضيّق شيئاً
    if (value === undefined || value === false) return [];
    const { label, names, text, none } = SHIPMENT_CONDITIONS[key];
    if (none && value === NO_ONE) return [[label, none]];
    if (names) return [[label, named(REFERENCES[names], String(value))]];
    return [[label, key === "q" ? searched(String(value)) : text(String(value))]];
  });
