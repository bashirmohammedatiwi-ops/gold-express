/** كل ليلة: ما بعهدة الشركة عندنا وعندها. يُكتب ما اختلف وحده */
import { isoDayOf, STATUS_LABELS } from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, sql } from "drizzle-orm";
import type { Db, Tx } from "../../../db/client.ts";
import {
  carrierChecks,
  carrierDifferences,
  carrierParcels,
  shipments,
} from "../../../db/schema/index.ts";
import { BATCH, drain, inTurn } from "../../../lib/in-turn.ts";
import type { ShipmentRow } from "../../shipments/shipment-row.ts";
import type { CarrierRecord } from "../carrier-file.ts";
import type { CarrierLink } from "./carrier-link.ts";
import type { Connector } from "./connector.ts";

const FROM_HOUR = 2;
/** أكثر من هذا خلل في الربط نفسه، لا فروق تُراجع واحدة واحدة */
const SHOWN = 200;

const money = (amount: number) => `${amount.toLocaleString("en")} د.ع`;

/** تستدعيها المهمة كل ساعة، وتفحص كل شركة مرة في الليلة. ما تعذر فحصه يُعاد بعد ساعة */
export async function checkCarriersNightly(db: Db, link: CarrierLink, now = new Date()) {
  const day = isoDayOf(now);
  if (now < new Date(`${day}T0${FROM_HOUR}:00:00+03:00`)) return;
  await inTurn(await link.linked(), async ({ carrier, connector }) => {
    const { merchantId: carrierId } = carrier;
    const isToday = and(eq(carrierChecks.carrierId, carrierId), eq(carrierChecks.day, day));
    if ((await db.asSystem((tx) => tx.$count(carrierChecks, isToday))) > 0) return;
    const { matched, differences } = await compareAll(db, link, carrier, connector);
    await db.asSystem(async (tx) => {
      const written = await tx
        .insert(carrierChecks)
        .values({ carrierId, day, matched })
        .onConflictDoNothing()
        .returning();
      // سبقه سيرفر آخر إلى هذا الفحص
      if (written.length === 0 || differences.length === 0) return;
      await tx
        .insert(carrierDifferences)
        .values(differences.map((one) => ({ carrierId, day, ...one })));
    });
  });
}

type Difference = Omit<typeof carrierDifferences.$inferInsert, "carrierId" | "day">;

async function compareAll(
  db: Db,
  link: CarrierLink,
  carrier: CarrierRecord,
  connector: Connector,
): Promise<{ matched: number; differences: Difference[] }> {
  const differences: Difference[] = [];
  let matched = 0;
  await drain(
    (after) => db.asSystem((tx) => heldAfter(tx, carrier.merchantId, after)),
    async ({ theirNumber, lastCode, ...parcel }) => {
      const said = await connector.read(theirNumber);
      const theirs = differenceIn(parcel, lastCode, said);
      if (theirs === null) matched += 1;
      else if (differences.length < SHOWN) {
        const ours = `${STATUS_LABELS[parcel.status]}، ${money(parcel.codAmount)}`;
        const { id: parcelId, branchId, number } = parcel;
        differences.push({ parcelId, branchId, number, theirNumber, ours, theirs });
      }
      // فاتنا خبرها، فيُطبق الآن كأنه وصل
      if (said && said.code !== lastCode) await link.hear(carrier, theirNumber, said);
    },
  );
  return { matched, differences };
}

/** null إذا تطابقا. ما رجع من تسليم جزئي لا مبلغ له عندنا، ونظامها يذكر ما قبضته من الأصل */
function differenceIn(
  { codAmount, splitFromId }: Pick<ShipmentRow, "codAmount" | "splitFromId">,
  lastCode: string | null,
  said: Awaited<ReturnType<Connector["read"]>>,
): string | null {
  if (!said) return "لا يعرفها نظامها";
  const isKnown = lastCode === null || said.code === lastCode;
  if (isKnown && (splitFromId !== null || said.expects === codAmount)) return null;
  return `${said.code}، ${money(said.expects)}`;
}

const heldAfter = (tx: Tx, carrierId: number, after: number) =>
  tx
    .select({
      id: carrierParcels.id,
      branchId: carrierParcels.branchId,
      number: shipments.number,
      theirNumber: sql<string>`${carrierParcels.number}`,
      lastCode: carrierParcels.lastCode,
      status: shipments.status,
      codAmount: shipments.codAmount,
      splitFromId: shipments.splitFromId,
    })
    .from(carrierParcels)
    .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
    .where(
      and(
        eq(carrierParcels.carrierId, carrierId),
        eq(carrierParcels.status, "held"),
        isNotNull(carrierParcels.number),
        gt(carrierParcels.id, after),
      ),
    )
    .orderBy(asc(carrierParcels.id))
    .limit(BATCH);
