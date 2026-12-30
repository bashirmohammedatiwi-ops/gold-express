/** الشحنة التجريبية كما يقرؤها صاحبها، وكما تصله في إشعاره وعلى ملصقها */
import {
  type ApiEventShipment,
  type ApiShipment,
  type ApiWarningCode,
  isDelivered,
  isoDayOf,
  memberCan,
  type ShipmentEventType,
  type WorkRules,
} from "@dahab/shared";
import sharp from "sharp";
import type { Tx } from "../../db/client.ts";
import type { Member } from "../../lib/member.ts";
import type { Label } from "../labels/label-data.ts";
import { type DoorFacts, mayShare, NOTHING_AT_DOOR, photoUrl } from "../webhooks/door-facts.ts";
import { tellMerchant } from "../webhooks/tell.ts";
import { type Links, warningsOf } from "./api-shipment-view.ts";
import type { TestRow } from "./test-orders.ts";
import { isTestStore } from "./test-stores.ts";

/** من يعرض شحناته: مفتاحه، وما يعطيه فرعه للمتاجر */
export interface TestReader {
  member: Member;
  rules: WorkRules;
  links: Links;
}

const TEST_COURIER = { name: "مندوب للتجربة", phone: "07700000000" };

/** مندوبها وصورتها ليسا حقيقيين، ويأتيان في وقتهما كما في الحقيقية */
function doorFacts({ number, shipment }: TestRow, { rules, links }: TestReader): DoorFacts {
  if (shipment.status === "out_for_delivery" && !shipment.is_returning) {
    const phone = mayShare(rules, "courierToStore") ? TEST_COURIER.phone : null;
    return { ...NOTHING_AT_DOOR, courier: { name: TEST_COURIER.name, phone } };
  }
  if (!isDelivered(shipment.status) || !mayShare(rules, "photoToStore")) return NOTHING_AT_DOOR;
  return { ...NOTHING_AT_DOOR, delivery_photo_url: photoUrl(links.api, number) };
}

export function viewTestRow(
  row: TestRow,
  reader: TestReader,
  warnings: readonly ApiWarningCode[] = [],
): ApiShipment {
  const { number, shipment } = row;
  return {
    ...{ ...shipment, ...doorFacts(row, reader), number, warnings: warningsOf(warnings) },
    order: shipment.order ?? null,
    fee: memberCan(reader.member, "fee.read") ? shipment.fee : null,
    tracking_url: `${reader.links.tracking}${number}`,
    label_url: `${reader.links.api}/v1/shipments/${number}/label`,
  };
}

export function tellTest(
  tx: Tx,
  row: TestRow,
  reader: TestReader,
  type: ShipmentEventType,
): Promise<void> {
  const { merchantId, storeId } = row;
  const shown = viewTestRow(row, reader);
  const { number, reference, order, store_id, status, status_text, is_returning } = shown;
  const { cod_amount, failure_reason, failure_text, postponed_to } = shown;
  const { courier, delivery_photo_url } = shown;
  // متجر أضافته التجربة لا يعرفه سجل الأحداث، ومن يراه يرى الحساب كله
  const where = { merchantId, storeId: isTestStore(storeId) ? null : storeId };
  return tellMerchant(tx, { ...where, mode: "test" }, type, {
    ...{ number, reference, order, store_id, status, status_text, is_returning, cod_amount },
    ...{ failure_reason, failure_text, postponed_to, courier, delivery_photo_url, part_of: null },
  } satisfies ApiEventShipment);
}

export const testLabel = ({ number, shipment, createdAt }: TestRow): Label => ({
  storeName: null,
  createdDay: isoDayOf(createdAt),
  ...{ number, merchantName: "شحنة تجريبية، لا تُسلَّم", destinationCode: "تجربة" },
  ...{ reference: shipment.reference, recipientName: shipment.name },
  secondPhone: null,
  ...{ governorate: shipment.province, areaName: shipment.area?.name ?? null },
  ...{ address: shipment.address, codAmount: shipment.cod_amount, pieces: shipment.pieces },
  ...{ allowOpen: shipment.allow_open, goods: shipment.description, notes: shipment.notes },
  parcel: shipment.order ? { no: shipment.order.parcel, of: shipment.order.parcels } : null,
  trackingToken: number,
});

/** صورة بلا شيء فيها، بصيغة صور المندوبين ومقاسها */
export const testPhoto = (): Promise<Buffer> =>
  sharp({ create: { width: 1200, height: 1600, channels: 3, background: "#d9b45b" } })
    .webp()
    .toBuffer();
