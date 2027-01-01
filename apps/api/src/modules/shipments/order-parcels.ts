/** طلب في عدة طرود: كل طرد شحنة، والأجرة واحدة والزبون واحد. القواعد في docs/decisions.md */
import { DELIVERED_STATUSES, OPEN_STATUSES } from "@dahab/shared";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import { changes } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Events, ShipmentHappening } from "../../lib/events.ts";
import { IS_OPEN } from "../../lib/scope.ts";
import { feePaidBy } from "../money/fee-paid.ts";
import {
  forTimeline,
  recordEvent,
  SHIPMENT_LOCK,
  type ShipmentPatch,
  type ShipmentRow,
} from "./shipment-row.ts";

/** مكان الطرد في طلبه عند إنشائه. number رقم أول طرد، وnull للأول نفسه */
export interface OrderPlace {
  number: string | null;
  no: number;
  count: number;
  hasFee: boolean;
}

/**
 * الطلب كله بزبونه، وفيه أول طرد، وmore ما يخص كل طرد بعده. الأجرة على أكبرها مبلغاً، فلا يظهر
 * طرد مبلغه أقل من أجرته.
 */
export async function insertParcels<Parcel extends { codAmount: number }>(
  first: Parcel,
  more: readonly Partial<Parcel>[],
  insert: (parcel: Parcel, place?: OrderPlace) => Promise<ShipmentRow>,
): Promise<ShipmentRow[]> {
  if (more.length === 0) return [await insert(first)];
  const parcels = [first, ...more.map((parcel) => ({ ...first, ...parcel }))];
  const amounts = parcels.map(({ codAmount }) => codAmount);
  const bearer = amounts.indexOf(Math.max(...amounts));
  const rows: ShipmentRow[] = [];
  for (const [i, parcel] of parcels.entries()) {
    const number = rows[0]?.number ?? null;
    const place = { number, no: i + 1, count: parcels.length, hasFee: i === bearer };
    rows.push(await insert(parcel, place));
  }
  return rows;
}

const siblings = (row: ShipmentRow): SQL | undefined =>
  and(eq(shipments.orderNumber, row.orderNumber ?? ""), ne(shipments.id, row.id));

/** بقية طرود طلبها بترتيبها، بصلاحية النظام: قد يكون أحدها في فرع آخر */
export async function siblingsOf(tx: Tx, row: ShipmentRow): Promise<ShipmentRow[]> {
  if (row.orderNumber === null) return [];
  return elevated(tx, () =>
    tx.select().from(shipments).where(siblings(row)).orderBy(asc(shipments.parcelNo)),
  );
}

export const isOpen = ({ status }: ShipmentRow) => OPEN_STATUSES.includes(status);
const isDelivered = ({ status }: ShipmentRow) =>
  (DELIVERED_STATUSES as readonly string[]).includes(status);

export const written = async (tx: Tx, id: number, patch: ShipmentPatch): Promise<ShipmentRow> =>
  onlyRow(await tx.update(shipments).set(patch).where(eq(shipments.id, id)).returning());

/** ينقل ما لم يدفعه الزبون منها. null إذا لم يبق ما يُنقل */
export async function moveFee(tx: Tx, from: ShipmentRow, to: ShipmentRow) {
  const fee = from.fee ?? 0;
  const moved = fee - (await feePaidBy(tx, from.id));
  if (moved <= 0) return null;
  const share = Math.round(((from.destinationShare ?? 0) * moved) / fee);
  return {
    from: await written(tx, from.id, {
      fee: fee - moved,
      destinationShare: (from.destinationShare ?? 0) - share,
    }),
    to: await written(tx, to.id, {
      fee: (to.fee ?? 0) + moved,
      destinationShare: (to.destinationShare ?? 0) + share,
    }),
  };
}

/** العملية تُكتب على طردها، وهذا على الطرد الآخر، فلا تتغير أجرته بلا أثر */
export const noteFee = (
  tx: Tx,
  before: ShipmentRow,
  after: ShipmentRow,
  { at, note }: { at: Date; note: string },
) =>
  recordEvent(tx, after, {
    ...{ at, type: "edit", actorName: null, branchId: after.currentBranchId, note },
    details: { before: { fee: before.fee }, after: { fee: after.fee } },
  });

/** قبل تسليمه: أول ما يستلمه الزبون من طلبه عليه الأجرة. من سُلّم قبله أخذها، فلا يُنظر إليه */
export async function takeOrderFee(tx: Tx, given: ShipmentRow, at: Date): Promise<ShipmentRow> {
  if (given.orderNumber === null) return given;
  return elevated(tx, async () => {
    const bearers = await tx
      .select()
      .from(shipments)
      .where(
        and(
          siblings(given),
          gt(shipments.fee, 0),
          notInArray(shipments.status, [...DELIVERED_STATUSES]),
        ),
      )
      .orderBy(asc(shipments.id))
      .for(SHIPMENT_LOCK);
    let row = given;
    for (const bearer of bearers) {
      const moved = await moveFee(tx, bearer, row);
      if (!moved) continue;
      row = moved.to;
      const note = `أجرة الطلب واحدة، وأخذها الطرد ${row.parcelNo} عند تسليمه`;
      await noteFee(tx, bearer, moved.from, { at, note });
    }
    return row;
  });
}

/**
 * قبل أن ينتهي بلا تسليم: الأجرة تنتقل إلى طرد ما زال في طريقه. ما يعمل عليه غيرنا الآن لا ننتظره،
 * فقد يكون ينتظرنا هو: تبقى الأجرة هنا، ويأخذها أول ما يُسلَّم.
 */
export async function leaveOrderFee(tx: Tx, row: ShipmentRow, at: Date): Promise<ShipmentRow> {
  if (row.orderNumber === null || !row.fee) return row;
  return elevated(tx, async () => {
    const [next] = await tx
      .select()
      .from(shipments)
      .where(and(siblings(row), IS_OPEN))
      // ما يمشي إلى الزبون قبل ما يعود منه
      .orderBy(asc(shipments.direction), desc(shipments.codAmount), asc(shipments.id))
      .limit(1)
      .for(SHIPMENT_LOCK, { skipLocked: true });
    const moved = next && (await moveFee(tx, row, next));
    if (!moved) return row;
    const note = `أجرة الطلب واحدة، وانتقلت إليه من الطرد ${row.parcelNo}`;
    await noteFee(tx, next, moved.to, { at, note });
    return moved.from;
  });
}

/**
 * ما على التاجر عندما يرجع إليه طرد. لما أُرسل وحده: أجرة الرجوع إلا ما دفعه الزبون. ولطرد من طلب:
 * لا شيء حتى ينتهي آخرها، ثم أجرة رجوع واحدة إذا رجعت كلها، أو أجرة التوصيل إذا سُلّم بعضها ولم تُؤخذ.
 */
export async function owedAtReturn(
  tx: Tx,
  row: ShipmentRow,
  returnFee: () => Promise<number>,
): Promise<number> {
  const others = await siblingsOf(tx, row);
  if (others.some(isOpen)) return 0;
  const undelivered = [row, ...others.filter((one) => !isDelivered(one))];
  let paid = 0;
  for (const { id } of undelivered) paid += await feePaidBy(tx, id);
  const fee = others.some(isDelivered)
    ? undelivered.reduce((sum, one) => sum + (one.fee ?? 0), 0)
    : await returnFee();
  return fee - paid;
}

/** الطرد الآخر الذي عليه أجرة الطلب. undefined إذا كانت على هذا، أو أُرسل وحده */
export const feeBearerOf = async (tx: Tx, row: ShipmentRow): Promise<ShipmentRow | undefined> =>
  (await siblingsOf(tx, row)).find(({ fee }) => fee);

/** منطقة جديدة تغيّر أجرة الطلب، وأجرته على طرد واحد منه. منه تُغيّر، وتتغير معه البقية */
export async function pricedInOrder<Priced extends { fee: number; destinationShare: number }>(
  tx: Tx,
  row: ShipmentRow,
  priced: Priced,
): Promise<Priced> {
  const bearer = await feeBearerOf(tx, row);
  if (!bearer) return priced;
  if (isOpen(bearer)) {
    const text = `غيّر منطقة الطلب من الطرد ${bearer.parcelNo} (${bearer.number})، فعليه الأجرة، وتتغير معه بقية الطرود`;
    throw invalidField("areaId", text);
  }
  return { ...priced, fee: 0, destinationShare: 0 };
}

const PLACE = ["governorate", "areaId", "areaText", "destinationBranchId", "address"] as const;
/** ما يخص الزبون والطلب، لا الطرد */
const SHARED = [
  ...PLACE,
  ...(["reference", "recipientName", "recipientPhone", "recipientPhone2"] as const),
];

/**
 * من يعدّل طلباً أو يسلّم منه ينتظر من سبقه: كل منهم يقفل طرده ثم بقية طروده، فلو قفل اثنان طرديهما
 * معاً لانتظر كل منهما الآخر. يُنادى قبل قفل الطرد. ولا ينتظره من يمسح: لا يقفل إلا طرده.
 */
export const waitForOrder = (tx: Tx, number: string) => waitForOrders(tx, [number]);

/** لمن يغيّر طروداً من طلبات كثيرة: كلها أولاً وبترتيب واحد، فلا ينتظر اثنان أحدهما الآخر */
export const waitForOrders = (tx: Tx, numbers: readonly string[]) =>
  tx.execute(sql`with found as materialized (
      select distinct
        hashtextextended('order:' || coalesce(${shipments.orderNumber}, ${shipments.number}), 0) as key
      from ${shipments} where ${inArray(shipments.number, [...numbers])} order by key)
    select pg_advisory_xact_lock(key) from found`);

/** ما تغيّر من بيانات الزبون في طرد يتغير في كل طرد من طلبه ما زال في طريقه إليه */
export const shareWithOrder =
  (events: Pick<Events, "shipment">) =>
  async (tx: Tx, happening: ShipmentHappening): Promise<void> => {
    const { type, before, after, at, actor } = happening;
    if (after.orderNumber === null || before === null) return;
    if (type !== "edit" && type !== "change") return;
    const changed = SHARED.filter((key) => before[key] !== after[key]);
    if (changed.length === 0) return;
    await elevated(tx, async () => {
      const said: ShipmentPatch = Object.fromEntries(changed.map((key) => [key, after[key]]));
      if (PLACE.some((key) => changed.includes(key))) said.addressFailedAt = null;
      // الأجرة على الذي غُيّرت منطقته، أو أُخذت مع ما سُلّم
      const { feeSource, agreementId, areaId } = after;
      const fee = areaId === null ? null : 0;
      const price = changed.includes("areaId") && {
        ...{ feeSource, agreementId, fee, destinationShare: fee },
      };
      const others = await tx
        .select()
        .from(shipments)
        .where(
          and(
            siblings(after),
            inArray(shipments.status, [...OPEN_STATUSES]),
            eq(shipments.direction, "forward"),
            isNull(shipments.returnDecidedAt),
          ),
        )
        .orderBy(asc(shipments.id))
        .for(SHIPMENT_LOCK);
      for (const one of others) {
        // ما وصله التغيير من قبل يقف عنده، ومنه الطرد الذي بدأ منه
        const diff = changes(one, said);
        if (!diff) continue;
        const now = await written(tx, one.id, { ...said, ...price });
        const note = `تغيّر مع الطرد ${after.parcelNo} من طلبه`;
        await recordEvent(tx, now, {
          ...{ at, type, note, details: forTimeline(diff) },
          ...{ actorId: actor?.id ?? null, actorName: actor?.fullName ?? null },
          branchId: now.currentBranchId,
        });
        await events.shipment(tx, { type, at, actor, note, before: one, after: now });
      }
    });
  };
