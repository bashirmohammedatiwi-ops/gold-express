/** إثبات شحنة واحدة كما يراه موظفنا: ما تحتاجه، وما أُرسل، وما صُوّر */
import { can, type DeliveryProof } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { deliveryCodes, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { parcelPhotosOf } from "../merchant-shipments/parcel-photos.ts";
import { viewPlace } from "./delivery-place.ts";
import { proofOf } from "./proof.ts";
import { shipmentPhotosOf } from "./shipment-photos.service.ts";

export async function viewProof(tx: Tx, actor: Actor, number: string): Promise<DeliveryProof> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
  if (!row) throw notFound("الشحنة");
  const isOut = row.status === "out_for_delivery";
  const proof = isOut ? await proofOf(tx, row) : ({ need: "none", code: null } as const);
  const codes = await tx
    .select()
    .from(deliveryCodes)
    .where(eq(deliveryCodes.shipmentId, row.id))
    .orderBy(asc(deliveryCodes.id));
  return {
    ...proof,
    codes: codes.map(({ way, createdAt, usedAt, issuedByName }) => ({
      way,
      sentAt: createdAt.toISOString(),
      usedAt: usedAt?.toISOString() ?? null,
      issuedByName: way === "substitute" ? issuedByName : null,
    })),
    photos: await shipmentPhotosOf(tx, row.id),
    packed: await parcelPhotosOf(tx, row.id),
    delivered: await viewPlace(tx, row),
    mayHelp:
      proof.need !== "none" && row.holderUserId !== actor.id && can(actor, "shipments.follow_up"),
  };
}
