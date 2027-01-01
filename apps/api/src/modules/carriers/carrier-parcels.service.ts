/** ما بعهدة الشركة كما تتابعه الفروع، وما يسجله موظف بعد أن سألها */
import {
  CARRIER_MEANINGS,
  type CarrierParcel,
  type CarrierParcelFilter,
  type CarrierRecorded,
  can,
  type carrierParcelsQuery,
  type carrierResultBody,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, lt, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas, carrierParcels, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { IS_SILENT } from "./carrier-figures.ts";
import { carrierOf, waitForOrderOf } from "./carrier-file.ts";
import type { NewsReader } from "./carrier-news.ts";
import { correctPart, isAskingMerchant } from "./partial-refusal.ts";

const IS_HELD = eq(carrierParcels.status, "held");
const FILTERS: Record<CarrierParcelFilter, SQL | undefined> = {
  held: IS_HELD,
  silent: and(IS_HELD, IS_SILENT),
  returning: and(IS_HELD, isNotNull(shipments.returnDecidedAt)),
  sent_back: and(IS_HELD, isNotNull(carrierParcels.saidReturnedAt)),
  ended: eq(carrierParcels.status, "ended"),
};

const SHOWN = {
  id: carrierParcels.id,
  number: shipments.number,
  theirNumber: carrierParcels.number,
  recipientName: shipments.recipientName,
  areaName: areas.name,
  codAmount: shipments.codAmount,
  status: shipments.status,
  branchName: branchNameOf(carrierParcels.branchId),
  confirmedAt: carrierParcels.confirmedAt,
  heardAt: carrierParcels.heardAt,
  lastCode: carrierParcels.lastCode,
  returnDecidedAt: shipments.returnDecidedAt,
};

export class CarrierParcelsService {
  readonly #db: Db;
  readonly #news: NewsReader;

  constructor(db: Db, news: NewsReader) {
    this.#db = db;
    this.#news = news;
  }

  list(
    actor: Actor,
    carrierId: number,
    { filter, cursor }: z.output<typeof carrierParcelsQuery>,
    size = PAGE,
  ): Promise<{ items: CarrierParcel[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
      await carrierOf(tx, carrierId);
      const rows = await tx
        .select(SHOWN)
        .from(carrierParcels)
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(
          and(
            eq(carrierParcels.carrierId, carrierId),
            inBranches(actor, carrierParcels.branchId),
            FILTERS[filter],
            cursor ? lt(carrierParcels.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(carrierParcels.id))
        .limit(size + 1);
      const { items, nextCursor } = pageOf(rows, ({ id }) => id, size);
      return {
        nextCursor,
        items: items.map(({ returnDecidedAt, confirmedAt, heardAt, ...parcel }) => ({
          ...parcel,
          confirmedAt: confirmedAt?.toISOString() ?? null,
          heardAt: heardAt?.toISOString() ?? null,
          isReturning: returnDecidedAt !== null,
        })),
      };
    });
  }

  /** قالته بالهاتف أو بالورق. يمر من الطريق نفسه الذي تمر منه أخبار نظامها */
  record(
    actor: Actor,
    carrierId: number,
    { requestId, number, meaning, reason, ...said }: z.output<typeof carrierResultBody>,
  ): Promise<CarrierRecorded> {
    return this.#db.asActor(actor, async (tx) => {
      const carrier = await carrierOf(tx, carrierId);
      const [parcel] = await tx
        .select({ id: carrierParcels.id, shipmentId: carrierParcels.shipmentId })
        .from(carrierParcels)
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .where(
          and(
            eq(shipments.number, number),
            eq(carrierParcels.carrierId, carrierId),
            inBranches(actor, carrierParcels.branchId),
          ),
        )
        .orderBy(desc(carrierParcels.id))
        .limit(1);
      if (!parcel || !can(actor, "shipments.follow_up")) throw notFound("الشحنة عند هذه الشركة");
      await waitForOrderOf(tx, parcel.id);
      await correctPart(tx, actor, parcel.shipmentId, { meaning, note: said.note });
      const outcome = await this.#news.tell(
        tx,
        { carrier, by: actor },
        parcel.id,
        {
          ...said,
          externalId: `staff-${requestId}`,
          code: CARRIER_MEANINGS[meaning],
          saidAt: new Date(),
        },
        { meaning, reason },
      );
      const asksMerchant = await isAskingMerchant(tx, parcel.shipmentId);
      if (outcome?.status === "refused" && !(meaning === "partial" && asksMerchant)) {
        throw new AppError(409, "impossible", outcome.problem ?? "لا يمكن أن يحدث");
      }
      return { asksMerchant };
    });
  }
}
