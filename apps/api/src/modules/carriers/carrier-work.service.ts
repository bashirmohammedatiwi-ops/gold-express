/** عمل المخزن مع الشركة: يمسح ما يسلّمه، ثم تؤكد عدده، ثم يستلم منها ما رجع */
import {
  type CarrierBatch,
  type CarrierWaiting,
  type CarrierWork,
  type carrierConfirmBody,
  type carrierScanBody,
  normalizeCode,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { areas, carrierBatches, carrierParcels, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { findParcel } from "../scans/find-parcel.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import {
  confirmParcel,
  dropParcel,
  endIfDone,
  lockBatch,
  notWaiting,
  parcelsWhere,
  viewBatch,
  viewBatches,
} from "./carrier-batch.ts";
import { countReady, priceOf, shelfFor } from "./carrier-choice.ts";
import {
  assertWorking,
  BATCH_LOCK,
  type BatchRow,
  type CarrierRecord,
  carrierOf,
  carriersOf,
  isWorking,
  lockCarrier,
  lockParcel,
} from "./carrier-file.ts";
import { exposureOf } from "./carrier-money.ts";
import { assertMayGo, refuse } from "./carrier-refusals.ts";
import { assertWorksAt } from "./carrier-rights.ts";

const roomOf = async (tx: Tx, carrier: CarrierRecord): Promise<number> =>
  Math.max(0, (carrier.debtCeiling ?? 0) - (await exposureOf(tx, carrier.merchantId)));

export class CarrierWorkService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  /** الشركات التي عندها عمل في هذا المخزن الآن */
  waiting(actor: Actor, branchId: number): Promise<{ items: CarrierWaiting[] }> {
    return this.#db.asActor(actor, async (tx) => {
      await assertWorksAt(tx, actor, branchId);
      const ready = await countReady(tx, branchId);
      const listed = await tx
        .select({
          id: carrierParcels.carrierId,
          listed: sql<number>`count(*) filter (where ${carrierParcels.status} = 'listed')::int`,
          given: sql<number>`count(*) filter (where ${carrierParcels.status} = 'given')::int`,
          sentBack: sql<number>`count(*) filter (where ${carrierParcels.status} = 'held')::int`,
        })
        .from(carrierParcels)
        .where(
          and(
            eq(carrierParcels.branchId, branchId),
            or(inArray(carrierParcels.status, ["listed", "given"]), SENT_BACK),
          ),
        )
        .groupBy(carrierParcels.carrierId);
      const ids = [...new Set([...ready.keys(), ...listed.map(({ id }) => id)])];
      const items = (await carriersOf(tx, ids)).map(({ merchantId: id, name }) => ({
        ...{ id, name, ready: ready.get(id) ?? 0 },
        ...(listed.find((one) => one.id === id) ?? { listed: 0, given: 0, sentBack: 0 }),
      }));
      return {
        items: items.filter((one) => one.ready + one.listed + one.given + one.sentBack > 0),
      };
    });
  }

  work(actor: Actor, carrierId: number, branchId: number): Promise<CarrierWork> {
    return this.#db.asActor(actor, async (tx) => {
      await assertWorksAt(tx, actor, branchId);
      const carrier = await carrierOf(tx, carrierId);
      const batches = await viewBatches(
        tx,
        actor,
        and(
          eq(carrierBatches.carrierId, carrierId),
          eq(carrierBatches.branchId, branchId),
          inArray(carrierBatches.status, ["open", "given"]),
        ),
      );
      const shelf = isWorking(carrier)
        ? await shelfFor(tx, carrierId, branchId, await roomOf(tx, carrier))
        : { ready: [], readyCount: 0, barred: [] };
      return {
        name: carrier.name,
        open: batches.find(({ status }) => status === "open") ?? null,
        given: batches.filter(({ status }) => status === "given"),
        ...shelf,
        ...(await sentBackTo(tx, carrierId, branchId)),
      };
    });
  }

  batch(actor: Actor, id: number): Promise<CarrierBatch> {
    return this.#db.asActor(actor, (tx) => viewBatch(tx, actor, id));
  }

  /** تدخل القائمة ولا تتغير عهدتها. رقمها عند الشركة يصل بعد قليل، ولا ينتظره المسح */
  scan(actor: Actor, carrierId: number, { branchId, code }: z.output<typeof carrierScanBody>) {
    return this.#db.asActor(actor, async (tx) => {
      await assertWorksAt(tx, actor, branchId);
      const row = await findParcel(tx, actor, normalizeCode(code));
      const found = await carrierOf(tx, carrierId);
      assertWorking(found);
      await assertMayGo(tx, found, branchId, row);
      const price = await priceOf(tx, carrierId, row);
      if (!price) throw refuse("not_covered");
      // آخر ما يمكن، لأن كل الفروع التي تسلّم لهذه الشركة تنتظره
      const carrier = await lockCarrier(tx, carrierId);
      assertWorking(carrier);
      if (row.codAmount > (await roomOf(tx, carrier))) throw refuse("over_ceiling");
      const batch = await openBatch(tx, actor, carrierId, branchId);
      const { id } = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(carrierParcels)
            .values({
              ...{ batchId: batch.id, carrierId, shipmentId: row.id, branchId, ...price },
              nextTryAt: carrier.link === "api" ? new Date() : null,
            })
            .returning({ id: carrierParcels.id }),
        ),
      );
      const { batchId, ...parcel } = onlyRow(await parcelsWhere(tx, eq(carrierParcels.id, id)));
      return { batchId, parcel };
    });
  }

  /** لم تخرج، أو قالت الشركة إنها لم تستلمها: تبقى على رفها وبعهدتنا */
  putBack(actor: Actor, batchId: number, number: string): Promise<CarrierBatch> {
    return this.#db.asActor(actor, async (tx) => {
      const batch = await this.#lock(tx, actor, batchId, ["open", "given"]);
      const [found] = await waitingIn(tx, batch, [number]);
      if (!found) throw notFound("الشحنة في هذه القائمة");
      await dropParcel(tx, found.id);
      await endIfDone(tx, batchId);
      return viewBatch(tx, actor, batchId);
    });
  }

  /** خرجت مع مندوب الشركة. تبقى بعهدتنا حتى تؤكد عددها */
  give(actor: Actor, batchId: number, receiverName: string): Promise<CarrierBatch> {
    return this.#db.asActor(actor, async (tx) => {
      const batch = await this.#lock(tx, actor, batchId, ["open"]);
      const listed = await waitingIn(tx, batch, null);
      if (listed.length === 0) throw new AppError(409, "empty", "امسح شحنة واحدة على الأقل");
      await elevated(tx, async () => {
        await tx
          .update(carrierParcels)
          .set({ status: "given" })
          .where(and(eq(carrierParcels.batchId, batchId), eq(carrierParcels.status, "listed")));
        await tx
          .update(carrierBatches)
          .set({ status: "given", givenAt: new Date(), receiverName })
          .where(eq(carrierBatches.id, batchId));
      });
      return viewBatch(tx, actor, batchId);
    });
  }

  /** عدّها مندوب الشركة ووقّع. ما لم يُؤكد يبقى ينتظر، ولا يوقف ما أُكد */
  confirm(
    actor: Actor,
    batchId: number,
    { numbers, confirmedBy }: z.output<typeof carrierConfirmBody>,
  ): Promise<CarrierBatch> {
    return this.#db.asActor(actor, async (tx) => {
      const batch = await this.#lock(tx, actor, batchId, ["given"]);
      const carrier = await carrierOf(tx, batch.carrierId);
      const waiting = await waitingIn(tx, batch, numbers);
      if (numbers !== null && waiting.length < new Set(numbers).size) {
        throw notWaiting();
      }
      for (const { id } of waiting) {
        const { parcel, row } = await lockParcel(tx, id);
        await confirmParcel(tx, this.#operations, {
          ...{ carrier, parcel, row, by: actor, name: confirmedBy },
        });
      }
      return viewBatch(tx, actor, batchId);
    });
  }

  /** رجعت من الشركة ومسحناها بأيدينا. تنتهي عهدتها هنا */
  receiveBack(actor: Actor, carrierId: number, input: z.output<typeof carrierScanBody>) {
    return this.#db.asActor(actor, async (tx) => {
      await assertWorksAt(tx, actor, input.branchId);
      const row = await findParcel(tx, actor, normalizeCode(input.code));
      if (row.carrierId !== carrierId || row.holderType !== "carrier") {
        throw new AppError(409, "not_with_carrier", "ليست بعهدة هذه الشركة");
      }
      const after = await this.#operations.apply(tx, actor, row, {
        operation: "back_to_warehouse",
      });
      return { number: after.number, isReturning: after.direction === "return" };
    });
  }

  async #lock(
    tx: Tx,
    actor: Actor,
    batchId: number,
    statuses: BatchRow["status"][],
  ): Promise<BatchRow> {
    const batch = await lockBatch(tx, actor, batchId);
    await assertWorksAt(tx, actor, batch.branchId);
    if (!statuses.includes(batch.status)) {
      throw new AppError(409, "batch_moved", "تغيرت حال هذه القائمة. حدّث الصفحة");
    }
    return batch;
  }
}

/** تقول الشركة إنها أعادتها وما زالت بعهدتها: مسحنا وحده ينهيها */
const SENT_BACK = and(eq(carrierParcels.status, "held"), isNotNull(carrierParcels.saidReturnedAt));
/** ما يُكتب منها. الباقي يُعدّ، وكله في شاشة شحناتها */
const SHOWN = 60;

async function sentBackTo(
  tx: Tx,
  carrierId: number,
  branchId: number,
): Promise<Pick<CarrierWork, "sentBack" | "sentBackCount">> {
  const here = and(
    eq(carrierParcels.carrierId, carrierId),
    eq(carrierParcels.branchId, branchId),
    SENT_BACK,
  );
  const rows = await tx
    .select({
      number: shipments.number,
      recipientName: shipments.recipientName,
      areaName: areas.name,
      codAmount: shipments.codAmount,
      saidAt: sql<Date>`${carrierParcels.saidReturnedAt}`.mapWith(carrierParcels.saidReturnedAt),
    })
    .from(carrierParcels)
    .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(here)
    .orderBy(asc(carrierParcels.saidReturnedAt), asc(carrierParcels.id))
    .limit(SHOWN);
  return {
    sentBack: rows.map((row) => ({ ...row, saidAt: row.saidAt.toISOString() })),
    sentBackCount: rows.length < SHOWN ? rows.length : await tx.$count(carrierParcels, here),
  };
}

/** مقفلة حتى تدخلها الشحنة، فلا تُسلَّم القائمة بين فتحها والإضافة إليها */
async function openBatch(
  tx: Tx,
  actor: Actor,
  carrierId: number,
  branchId: number,
): Promise<BatchRow> {
  return elevated(tx, async () => {
    const [open] = await tx
      .select()
      .from(carrierBatches)
      .where(
        and(
          eq(carrierBatches.carrierId, carrierId),
          eq(carrierBatches.branchId, branchId),
          eq(carrierBatches.status, "open"),
        ),
      )
      .for(BATCH_LOCK);
    if (open) return open;
    return onlyRow(
      await tx
        .insert(carrierBatches)
        .values({ carrierId, branchId, openedBy: actor.id, openedByName: actor.fullName })
        .returning(),
    );
  });
}

/** ما في القائمة وما زال بعهدتنا. numbers تكون null لكلها */
const waitingIn = (tx: Tx, { id }: BatchRow, numbers: string[] | null) =>
  elevated(tx, () =>
    tx
      .select({ id: carrierParcels.id })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(
        and(
          eq(carrierParcels.batchId, id),
          inArray(carrierParcels.status, ["listed", "given"]),
          numbers === null ? undefined : inArray(shipments.number, numbers),
        ),
      )
      .orderBy(asc(carrierParcels.shipmentId)),
  );
