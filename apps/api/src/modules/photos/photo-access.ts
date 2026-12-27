/** أي صورة يفتحها موظفنا: ما يخص عمله، في نطاقه */
import { can, OPENING_STAFF } from "@dahab/shared";
import { and, eq, exists, isNotNull, or, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import {
  cases,
  companyGoods,
  goodsPhotos,
  merchantActivations,
  merchants,
  openingPapers,
  parcelPhotos,
  photoLinks,
  photos,
  shipmentPhotos,
  shipments,
  tickets,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { inBranches, merchantsInScope, shipmentsInScope } from "../../lib/scope.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { goodsInScope } from "../company-goods/goods-file.ts";
import { ticketsInScope } from "../tickets/ticket-rules.ts";

export function opensFor(tx: Tx, actor: Actor): SQL | undefined {
  const seesTickets = can(actor, "tickets.work") || can(actor, "audit.read");
  const seesShipments = can(actor, "shipments.read");
  const inCase = tx
    .select({ id: photoLinks.id })
    .from(photoLinks)
    .leftJoin(tickets, eq(tickets.id, photoLinks.ticketId))
    .leftJoin(cases, eq(cases.id, photoLinks.caseId))
    .where(
      and(
        eq(photoLinks.photoId, photos.id),
        or(
          seesTickets ? and(isNotNull(tickets.id), ticketsInScope(actor)) : undefined,
          seesShipments ? and(isNotNull(cases.id), casesInScope(actor)) : undefined,
        ),
      ),
    );
  const atDoor = tx
    .select({ id: shipmentPhotos.id })
    .from(shipmentPhotos)
    .innerJoin(shipments, eq(shipments.id, shipmentPhotos.shipmentId))
    .where(and(eq(shipmentPhotos.photoId, photos.id), shipmentsInScope(actor)));
  const ofParcel = tx
    .select({ id: parcelPhotos.photoId })
    .from(parcelPhotos)
    .innerJoin(shipments, eq(shipments.id, parcelPhotos.shipmentId))
    .where(and(eq(parcelPhotos.photoId, photos.id), shipmentsInScope(actor)));
  const onPaper = tx
    .select({ id: openingPapers.id })
    .from(openingPapers)
    .where(and(eq(openingPapers.photoId, photos.id), inBranches(actor, openingPapers.branchId)));
  const onActivation = tx
    .select({ id: merchantActivations.id })
    .from(merchantActivations)
    .innerJoin(merchants, eq(merchants.id, merchantActivations.merchantId))
    .where(and(eq(merchantActivations.photoId, photos.id), merchantsInScope(actor)));
  const ofGoods = tx
    .select({ id: goodsPhotos.photoId })
    .from(goodsPhotos)
    .innerJoin(companyGoods, eq(companyGoods.id, goodsPhotos.goodsId))
    .where(and(eq(goodsPhotos.photoId, photos.id), goodsInScope(actor)));
  return or(
    exists(inCase),
    seesShipments ? or(exists(atDoor), exists(ofParcel)) : undefined,
    seesShipments ? exists(ofGoods) : undefined,
    OPENING_STAFF.some((permission) => can(actor, permission)) ? exists(onPaper) : undefined,
    // فيها توقيعه ورقم هويته
    can(actor, "merchants.write") ? exists(onActivation) : undefined,
  );
}
