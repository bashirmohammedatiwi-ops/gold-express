/** طلب في عدة طرود: كل طرد شحنة، ويجمعها رقم أول طرد */
import type { Status } from "./shipment.ts";

export const MOST_PARCELS = 10;

/** أي شحنة هي من طلبها. كلها null لما أُرسل وحده */
export interface InOrder {
  orderNumber: string | null;
  parcelNo: number | null;
  parcelCount: number | null;
}
export interface ParcelPlace {
  /** رقم أول طرد */
  order: string;
  no: number;
  of: number;
}

export const parcelOf = ({ orderNumber, parcelNo, parcelCount }: InOrder): ParcelPlace | null =>
  orderNumber === null || parcelNo === null || parcelCount === null
    ? null
    : { order: orderNumber, no: parcelNo, of: parcelCount };

/**
 * لماذا لا يزيد طرد على الطلب الآن. null: يزيد. بعد أن نستلم منه شيئاً يكون المندوب عدّ وذهب،
 * فالطرد الجديد زيارة أخرى لها أجرتها.
 */
export function noMoreParcels({
  status,
  parcel,
  siblings,
}: {
  status: Status;
  parcel: ParcelPlace | null;
  siblings: readonly { no: number; status: Status }[];
}): string | null {
  const all = [{ no: parcel?.no ?? 1, status }, ...siblings];
  if (status === "cancelled") return "أُلغي هذا الطرد، فلا يزيد عليه غيره";
  const taken = all.find((one) => one.status !== "new" && one.status !== "cancelled");
  if (taken) {
    const which = all.length > 1 ? `الطرد ${taken.no} من هذا الطلب` : "هذا الطلب";
    return `استلمنا ${which}، فلا يزيد عليه طرد. أضف الجديد وحده، وله أجرته`;
  }
  return Math.max(...all.map(({ no }) => no)) >= MOST_PARCELS
    ? `الطلب ${MOST_PARCELS} طرود أو أقل`
    : null;
}

/** كما يُطبع على الملصق ويقرؤه الجميع */
export const parcelText = ({ no, of }: Pick<ParcelPlace, "no" | "of">) => `طرد ${no} من ${of}`;

/** أرقام الطلب كله بترتيب طروده، بلا ما أُلغي. لما أُرسل وحده رقمه */
export const orderNumbers = ({
  number,
  parcel,
  siblings,
}: {
  number: string;
  parcel: ParcelPlace | null;
  siblings: readonly { number: string; no: number; status: Status }[];
}): string[] => {
  const others = siblings.filter(({ status }) => status !== "cancelled");
  return [{ number, no: parcel?.no ?? 1 }, ...others]
    .sort((a, b) => a.no - b.no)
    .map((one) => one.number);
};
