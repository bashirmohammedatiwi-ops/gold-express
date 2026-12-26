/** من يجيب عما وقف خارج العدد: مدير الفرع عن القيمة، والتاجر عن التغليف */
import type {
  OwnPackingCheck,
  Photo,
  ShipmentPickupCheck,
  ValueCheck,
  valueAnswerBody,
} from "@dahab/shared";
import { and, asc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  handovers,
  merchants,
  photos,
  pickupChecks,
  shipmentPhotos,
  shipments,
  stores,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { inBranches, shipmentsInScope } from "../../lib/scope.ts";
import { answerCheck, lockWaiting } from "./check-rows.ts";
import { assertValueSeen, valueNow } from "./high-value.ts";
import { placesOf } from "./own-places.ts";
import { letIn } from "./pickup-checks.ts";

/** أكثر ما ينتظر فرعاً واحداً في لحظة */
const MOST = 100;
const WAITS = and(pickupChecks.isOpen, isNull(pickupChecks.answer), isNotNull(pickupChecks.photo));

/** null ما زال ملفها في هاتف المندوب، أو انتهت مدة حفظه */
const photoOf = (photo: typeof photos.$inferSelect | null): Photo | null =>
  photo && {
    id: photo.id,
    takenAt: photo.takenAt?.toISOString() ?? null,
    sentAt: photo.sentAt.toISOString(),
  };

const readChecks = (tx: Tx, where: SQL | undefined) =>
  elevated(tx, () =>
    tx
      .select({
        ...{ check: pickupChecks, photo: photos },
        ...{ row: shipments, branchId: handovers.branchId },
        ...{ merchantName: merchants.name, storeName: stores.name },
      })
      .from(pickupChecks)
      .innerJoin(shipments, eq(shipments.id, pickupChecks.shipmentId))
      .innerJoin(handovers, eq(handovers.id, pickupChecks.handoverId))
      .innerJoin(merchants, eq(merchants.id, handovers.merchantId))
      .leftJoin(stores, eq(stores.id, handovers.storeId))
      .leftJoin(shipmentPhotos, eq(shipmentPhotos.id, pickupChecks.photo))
      .leftJoin(photos, and(eq(photos.id, shipmentPhotos.photoId), isNull(photos.removedAt)))
      .where(where)
      .orderBy(asc(pickupChecks.id))
      .limit(MOST),
  );

export async function packingOf(tx: Tx, member: Member): Promise<OwnPackingCheck[]> {
  const rows = await readChecks(
    tx,
    and(WAITS, eq(pickupChecks.kind, "packing"), placesOf(member, handovers)),
  );
  return rows.map(({ check, row, storeName, photo }) => ({
    ...{ id: check.id, number: row.number, recipientName: row.recipientName },
    ...{ storeName, photoId: photo?.id ?? null },
    courierName: check.askedByName,
  }));
}

export class PickupChecksService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  waiting(actor: Actor): Promise<ValueCheck[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await readChecks(
        tx,
        and(WAITS, eq(pickupChecks.kind, "value"), inBranches(actor, handovers.branchId)),
      );
      return rows.map(({ check, row, merchantName, branchId, photo }) => ({
        ...{ id: check.id, number: row.number, recipientName: row.recipientName },
        ...{ merchantName, branchId, photo: photoOf(photo) },
        ...{ value: valueNow(check, row) ?? 0, seal: check.seal ?? "" },
        ...{ askedByName: check.askedByName, askedAt: check.askedAt.toISOString() },
      }));
    });
  }

  /** ما حدث لها عند استلامها. يبقى دليلاً لمن يفتح قضيتها */
  ofShipment(actor: Actor, number: string): Promise<ShipmentPickupCheck[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [shipment] = await tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
      if (!shipment) throw notFound("الشحنة");
      const rows = await readChecks(tx, eq(pickupChecks.shipmentId, shipment.id));
      return rows.map(({ check, row, photo }) => ({
        ...{ id: check.id, kind: check.kind, value: valueNow(check, row), seal: check.seal },
        photo: photoOf(photo),
        ...{ askedByName: check.askedByName, askedAt: check.askedAt.toISOString() },
        ...{ answer: check.answer, answeredByName: check.answeredByName },
        answeredAt: check.answeredAt?.toISOString() ?? null,
        byApp: check.answeredByMember !== null,
      }));
    });
  }

  decide(
    actor: Actor,
    id: number,
    { agrees, value }: z.output<typeof valueAnswerBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await readChecks(
        tx,
        and(eq(pickupChecks.id, id), inBranches(actor, handovers.branchId)),
      );
      if (!seen) throw notFound("الشحنة");
      if (seen.photo === null) {
        throw new AppError(409, "photo_awaited", "لم تصل صورتها بعد. انتظرها ثم قرّر");
      }
      const by = { id: actor.id, name: actor.fullName };
      const { file, number } = await answer(
        tx,
        id,
        "value",
        agrees ? "agreed" : "refused",
        by,
        value,
      );
      await writeAudit(tx, meta, {
        ...{ actor, branchId: file.branchId, merchantId: file.merchantId },
        action: agrees ? "pickup_check.agreed" : "pickup_check.refused",
        entity: { id, label: `${number}، قيمة عالية` },
        after: { value, seal: seen.check.seal },
      });
    });
  }

  /** لا يوافق: يعيد تغليفها، ويمسحها المندوب من جديد */
  answerPacking(member: Member, id: number, agrees: boolean, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const [his] = await readChecks(tx, and(eq(pickupChecks.id, id), placesOf(member, handovers)));
      if (!his) throw notFound("الشحنة");
      const by = { memberId: member.id, name: member.fullName };
      const { file, number } = await answer(tx, id, "packing", agrees ? "agreed" : "repacks", by);
      await writeAudit(tx, meta, {
        ...{ actor: null, member, branchId: file.branchId, merchantId: file.merchantId },
        action: agrees ? "pickup_check.agreed" : "pickup_check.refused",
        entity: { id, label: `${number}، تغليف ضعيف` },
      });
    });
  }
}

const answer = (
  tx: Tx,
  id: number,
  kind: "packing" | "value",
  said: "agreed" | "refused" | "repacks",
  by: { id?: string; memberId?: number; name: string },
  seen?: number,
) =>
  elevated(tx, async () => {
    const { check, file, row } = await lockWaiting(tx, id, kind);
    if (seen !== undefined) await assertValueSeen(tx, check, row, seen);
    await answerCheck(tx, check.id, said, by);
    if (said === "agreed") await letIn(tx, file, row);
    return { file, number: row.number };
  });
