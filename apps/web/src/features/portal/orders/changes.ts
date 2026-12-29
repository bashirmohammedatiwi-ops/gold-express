/** ما يطلب التاجر تغييره بعد أن استلمنا الطلب، بترتيب ما يُطلب أكثر */
import type { ChangeKind, OwnShipment } from "@dahab/shared";
import { formatMoney, formatNumber, namedDay } from "@/lib/format";

export type Changeable = Exclude<ChangeKind, "cancel">;
type OwnChange = OwnShipment["changes"][number];

export const CHANGE_NAMES: Record<Changeable, string> = {
  amount: "المبلغ",
  address: "العنوان",
  date: "الموعد",
  note: "ملاحظة للمندوب",
  phone: "هاتف الزبون",
  phone2: "هاتف ثانٍ",
};

export const changeIn = (order: OwnShipment, kind: ChangeKind) =>
  order.changes.find((change) => change.kind === kind);

/** null إذا لا يُطلب الآن: ليس من عمله، أو يمنعه حال الطلب، أو طُلب وينتظر */
export function optionFor(order: OwnShipment, kind: ChangeKind) {
  if (changeIn(order, kind)?.tone === "waiting") return null;
  return order.options.find((option) => option.kind === kind && option.way !== "no") ?? null;
}
export const mayAskFor = (order: OwnShipment, kind: Changeable): boolean =>
  kind === "amount" ? order.amount.mayAsk : optionFor(order, kind) !== null;

const KINDS = Object.keys(CHANGE_NAMES) as Changeable[];
/** ما يُعرض بقيمته ليُغيَّر. بعد أن ينتهي الطلب لا يتغير فيه شيء، فلا قائمة كل أسطرها «انتهى» */
export function changeableIn(order: OwnShipment): Changeable[] {
  if (order.mayEdit || !KINDS.some((kind) => mayAskFor(order, kind))) return [];
  return KINDS.filter(
    (kind) => mayAskFor(order, kind) || order.options.some((option) => option.kind === kind),
  );
}

/** قيمته في الطلب الآن */
export function nowIn(order: OwnShipment, kind: Changeable): string {
  switch (kind) {
    case "amount":
      return order.codAmount === 0 ? "مدفوع" : formatMoney(order.codAmount);
    case "address":
      return order.address;
    case "date":
      return order.postponedTo ? namedDay(order.postponedTo) : "أقرب يوم عمل";
    case "note":
      return order.notes ?? "لا توجد";
    case "phone":
      return order.recipientPhone;
    case "phone2":
      return order.recipientPhone2 ?? "لا يوجد";
  }
}

/** الظاهر في الطلب قيمته الآن. الأخرى تُقال هنا: القديمة لما نُفذ، والمطلوبة لما ينتظر قراراً */
export function otherValue(order: OwnShipment, { kind, before, after }: OwnChange): string | null {
  if (kind === "cancel") return null;
  const isApplied = after === rawIn(order, kind);
  const other = isApplied ? before : after;
  if (other === null) return null;
  const shown =
    kind === "date" ? namedDay(other) : kind === "amount" ? formatNumber(Number(other)) : other;
  return isApplied ? `كان: ${shown}` : `المطلوب: ${shown}`;
}
const rawIn = (order: OwnShipment, kind: Changeable): string | null =>
  ({
    amount: String(order.codAmount),
    address: order.address,
    date: order.postponedTo,
    note: order.notes,
    phone: order.recipientPhone,
    phone2: order.recipientPhone2,
  })[kind];
