/** أي شحنات المخزن تذهب إلى هذه الشركة، وما الذي يمنع شحنة عنها */
import {
  bestCarrier,
  type CarrierOffer,
  type CarrierShelfParcel,
  type Governorate,
  isoDayOf,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  areas,
  carrierParcels,
  carrierPrices,
  carriers,
  shipments,
} from "../../db/schema/index.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

/** ما يعرضه المخزن من كل صنف. الباقي يُعدّ ولا يُكتب */
const SHOWN = 60;
const HISTORY_DAYS = 90;

/** نجاح كل شركة في كل محافظة، مما انتهى عندها في ثلاثة أشهر */
async function offersIn(tx: Tx): Promise<(CarrierOffer & { governorate: Governorate })[]> {
  return elevated(tx, async () => {
    const prices = await tx
      .select({
        carrierId: carrierPrices.carrierId,
        governorate: carrierPrices.governorate,
        fee: carrierPrices.centerFee,
      })
      .from(carrierPrices)
      .innerJoin(carriers, eq(carriers.merchantId, carrierPrices.carrierId))
      .where(
        and(carrierPrices.isRouted, isNotNull(carriers.startedAt), isNull(carriers.stoppedAt)),
      );
    const done = await tx
      .select({
        carrierId: carrierParcels.carrierId,
        governorate: shipments.governorate,
        finished: sql<number>`count(*)::int`,
        delivered: sql<number>`count(*) filter (where ${shipments.status} = 'delivered')::int`,
      })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(
        and(
          eq(carrierParcels.status, "ended"),
          sql`${carrierParcels.endedAt} > now() - make_interval(days => ${HISTORY_DAYS})`,
        ),
      )
      .groupBy(carrierParcels.carrierId, shipments.governorate);
    return prices.map((price) => {
      const past = done.find(
        (one) => one.carrierId === price.carrierId && one.governorate === price.governorate,
      );
      return { ...price, finished: past?.finished ?? 0, delivered: past?.delivered ?? 0 };
    });
  });
}

/** لكل شركة المحافظات التي تختارها القاعدة لها */
export async function routes(tx: Tx): Promise<Map<number, Governorate[]>> {
  const chosen = new Map<number, Governorate[]>();
  const byPlace = Map.groupBy(await offersIn(tx), ({ governorate }) => governorate);
  for (const [governorate, offers] of byPlace) {
    const best = bestCarrier(offers);
    if (best !== null) chosen.set(best, [...(chosen.get(best) ?? []), governorate]);
  }
  return chosen;
}

const isCarriers = sql`${shipments.merchantId} in (select merchant_id from carriers)`;
const inAnyList = sql`exists (select 1 from ${carrierParcels}
  where ${carrierParcels.shipmentId} = ${shipments.id} and ${carrierParcels.status} <> 'removed')`;

const onShelf = (branchId: number, governorates: Governorate[]) =>
  and(
    eq(shipments.currentBranchId, branchId),
    eq(shipments.status, "at_warehouse"),
    eq(shipments.direction, "forward"),
    inArray(shipments.governorate, governorates),
    or(isNull(shipments.postponedTo), lte(shipments.postponedTo, isoDayOf(new Date()))),
    sql`not ${isCarriers}`,
  );

const SHELF = {
  number: shipments.number,
  recipientName: shipments.recipientName,
  areaName: areas.name,
  codAmount: shipments.codAmount,
};

const shelf = (tx: Tx, where: SQL | undefined): Promise<CarrierShelfParcel[]> =>
  elevated(tx, () =>
    tx
      .select(SHELF)
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(where)
      .orderBy(asc(shipments.id))
      .limit(SHOWN),
  );

interface Shelf {
  ready: CarrierShelfParcel[];
  readyCount: number;
  barred: (CarrierShelfParcel & { why: string })[];
}
export const PASSED_ONE = "مرّت بشركة توصيل من قبل";
export const OVER_CEILING = "تتجاوز حد دينها";

export async function shelfFor(
  tx: Tx,
  carrierId: number,
  branchId: number,
  room: number,
): Promise<Shelf> {
  const governorates = (await routes(tx)).get(carrierId) ?? [];
  if (governorates.length === 0) return { ready: [], readyCount: 0, barred: [] };
  const here = onShelf(branchId, governorates);
  const fits = and(here, sql`not ${inAnyList}`, lte(shipments.codAmount, room));
  const passed = and(
    here,
    sql`exists (select 1 from ${carrierParcels}
      where ${carrierParcels.shipmentId} = ${shipments.id} and ${carrierParcels.status} = 'ended')`,
  );
  const tooMuch = and(here, sql`not ${inAnyList}`, sql`${shipments.codAmount} > ${room}`);
  const because = (why: string) => (parcel: CarrierShelfParcel) => ({ ...parcel, why });
  return {
    ready: await shelf(tx, fits),
    readyCount: await elevated(tx, () => tx.$count(shipments, fits)),
    barred: [
      ...(await shelf(tx, passed)).map(because(PASSED_ONE)),
      ...(await shelf(tx, tooMuch)).map(because(OVER_CEILING)),
    ],
  };
}

/** كم على الرف لكل شركة، بلا نظر إلى حد دينها: يظهر عند فتحها */
export async function countReady(tx: Tx, branchId: number): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  for (const [carrierId, governorates] of await routes(tx)) {
    const here = and(onShelf(branchId, governorates), sql`not ${inAnyList}`);
    counts.set(carrierId, await elevated(tx, () => tx.$count(shipments, here)));
  }
  return counts;
}

/** أجرتها عن هذه الشحنة. null إذا لا توصل إلى محافظتها */
export async function priceOf(tx: Tx, carrierId: number, row: ShipmentRow) {
  return elevated(tx, async () => {
    const [price] = await tx
      .select()
      .from(carrierPrices)
      .where(
        and(eq(carrierPrices.carrierId, carrierId), eq(carrierPrices.governorate, row.governorate)),
      );
    if (!price || row.areaId === null) return null;
    const [area] = await tx
      .select({ isCenter: areas.isCenter })
      .from(areas)
      .where(eq(areas.id, row.areaId));
    return { fee: area?.isCenter ? price.centerFee : price.edgeFee, returnFee: price.returnFee };
  });
}

export const isFromCarrier = (tx: Tx, merchantId: number): Promise<boolean> =>
  elevated(tx, async () => (await tx.$count(carriers, eq(carriers.merchantId, merchantId))) > 0);
