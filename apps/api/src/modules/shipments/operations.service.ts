/** تنفيذ العمليات على الشحنة، من أي تطبيق جاءت */
import { REFUSAL_LABELS, refusal } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { assertInput, detailsOf, type OperationInput, patchFor } from "./operation-effects.ts";
import { operatorOf } from "./operator.ts";
import { claimRequest, completeRequest } from "./requests.ts";
import { lockShipment, recordEvent, type ShipmentRow } from "./shipment-row.ts";

const resultOf = ({ number, status, direction, holderName }: ShipmentRow) => ({
  number,
  status,
  direction,
  holderName,
});

export class OperationsService {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;

  constructor(db: Db, events: Pick<Events, "shipment">) {
    this.#db = db;
    this.#events = events;
  }

  perform(actor: Actor, number: string, input: OperationInput) {
    return this.#db.asActor(actor, async (tx) => {
      const { operation } = input;
      if (await claimRequest(tx, actor, { id: input.requestId, operation, number })) {
        return resultOf(await lockShipment(tx, actor, number));
      }
      assertInput(input);
      const row = await lockShipment(tx, actor, number);
      const refused = refusal(operation, await operatorOf(tx, actor), row);
      if (refused) {
        throw new AppError(
          refused === "not_your_role" ? 403 : 409,
          refused,
          REFUSAL_LABELS[refused],
        );
      }

      const now = new Date();
      const patch = patchFor(operation, row, actor, input, now);
      if (patch.status && patch.status !== row.status) patch.statusChangedAt = now;
      const [after] = await tx
        .update(shipments)
        .set(patch)
        .where(eq(shipments.id, row.id))
        .returning();
      if (!after) throw notFound("الشحنة");

      await recordEvent(tx, after, {
        at: now,
        type: operation,
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? after.currentBranchId,
        stationId: actor.stationId,
        reason: input.reason ?? null,
        note: input.note ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        details: detailsOf(operation, row, after),
      });
      await this.#events.shipment(tx, { type: operation, at: now, actor, before: row, after });
      await completeRequest(tx, input.requestId, row.id);
      return resultOf(after);
    });
  }
}
