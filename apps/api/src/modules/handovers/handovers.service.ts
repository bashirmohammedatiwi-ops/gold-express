/** كشف العد من جهتنا: المندوب يعد عند التاجر، والمخزن يخرج الرواجع ويتابعها حتى تُؤكد */
import { type CourierPickups, can, type Handover } from "@dahab/shared";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { handovers, pickups, stores } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { findParcel, normalizeCode } from "../scans/find-parcel.ts";
import { courierAt, type OperationsService } from "../shipments/operations.service.ts";
import { lockShipment } from "../shipments/shipment-row.ts";
import {
  callOff,
  finish,
  giveTo,
  IS_OPEN_FILE,
  isAt,
  openFile,
  sendFile,
} from "./handover-file.ts";
import { addItem, type HandoverFile, removeItem } from "./handover-items.ts";
import { fullHandover, readHandovers } from "./handover-view.ts";
import { readPickups } from "./pickup-view.ts";

/** ما يراه المندوب في مرة واحدة. لا يصل أحد إليه في يوم */
const COURIER_MOST = 100;

export class HandoversService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  get(actor: Actor, id: number): Promise<Handover> {
    return this.#db.asActor(actor, (tx) => read(tx, actor, id));
  }

  /** ما على المندوب مع التجار الآن: من يمر عليه، وما ينتظر التأكيد */
  ofCourier(courier: Actor): Promise<CourierPickups> {
    return this.#db.asActor(courier, async (tx) => ({
      pickups: await readPickups(
        tx,
        and(eq(pickups.courierId, courier.id), isNull(pickups.endedAt)),
        [asc(pickups.dueAt), asc(pickups.id)],
        COURIER_MOST,
      ),
      handovers: await readHandovers(
        tx,
        and(eq(handovers.courierId, courier.id), IS_OPEN_FILE),
        COURIER_MOST,
      ),
    }));
  }

  /** يبدأ العد عند التاجر، ولو لم يطلبه أحد. وإذا كان الطلب لغيره صار له */
  startPickup(
    courier: Actor,
    place: { merchantId: number; storeId: number | null },
  ): Promise<{ id: number }> {
    return this.#db.asActor(courier, async (tx) => {
      const { branchId } = courier;
      if (branchId === null) throw forbidden("العد عمل مندوب في فرع");
      await assertWaitingAt(tx, { ...place, branchId });
      const file = await openFile(tx, courier, "pickup", { ...place, branchId });
      if (file.courierId !== courier.id) {
        throw new AppError(409, "other_courier", `بدأ العد هنا ${file.courierName}`);
      }
      await elevated(tx, () =>
        tx
          .update(pickups)
          .set({
            ...{ status: "on_way", handoverId: file.id },
            ...{ courierId: courier.id, courierName: courier.fullName },
          })
          .where(and(isAt(pickups, place), isNull(pickups.endedAt))),
      );
      return { id: file.id };
    });
  }

  scan(courier: Actor, id: number, code: string): Promise<Handover> {
    return this.#byCourier(courier, id, async (tx, file) => {
      if (file.status !== "counting") throw waitsForMerchant();
      await addItem(tx, courier, file, await findParcel(tx, courier, normalizeCode(code)));
    });
  }

  unscan(courier: Actor, id: number, number: string): Promise<Handover> {
    return this.#byCourier(courier, id, async (tx, file) => {
      if (file.status !== "counting") throw waitsForMerchant();
      const row = await lockShipment(tx, courier, number);
      await removeItem(tx, row.id);
    });
  }

  send(courier: Actor, id: number): Promise<Handover> {
    return this.#byCourier(courier, id, sendFile);
  }

  /** الراجع يخرج مع مندوب بدل أن يستلمه التاجر في الفرع */
  giveTo(actor: Actor, id: number, courierId: string): Promise<Handover> {
    return this.#change(actor, id, async (tx, file) => {
      if (file.kind !== "return") throw wrongKind();
      await giveTo(tx, file, await courierAt(tx, courierId, file.branchId));
    });
  }

  /** التاجر بلا تطبيق: يُكتب اسم من عدّ معنا، ويظهر ذلك في الكشف وفي السجل */
  withoutApp(actor: Actor, id: number, name: string, meta: RequestMeta): Promise<Handover> {
    return this.#change(actor, id, async (tx, file) => {
      await finish(tx, this.#operations, file, { memberId: null, name });
      await log(tx, meta, actor, "handover.without_app", file, { receiver: name });
    });
  }

  callOff(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<Handover> {
    return this.#change(actor, id, async (tx, file) => {
      // الراجع يعود إلى من يضعه على الرف، لا إلى من كان يحمله
      if (file.kind === "return" && !can(actor, "shipments.store")) throw forbidden();
      await callOff(tx, file, note);
      await log(tx, meta, actor, "handover.called_off", file, { reason: note });
    });
  }

  #byCourier(
    courier: Actor,
    id: number,
    run: (tx: Tx, file: HandoverFile) => Promise<unknown>,
  ): Promise<Handover> {
    return this.#change(courier, id, async (tx, file) => {
      if (file.kind !== "pickup") throw wrongKind();
      if (file.courierId !== courier.id) throw notFound("كشف العد");
      await run(tx, file);
    });
  }

  /** من يعمل عليه: مندوبه، أو مخزن فرعه */
  #change(
    actor: Actor,
    id: number,
    run: (tx: Tx, file: HandoverFile) => Promise<unknown>,
  ): Promise<Handover> {
    return this.#db.asActor(actor, async (tx) => {
      const [file] = await elevated(tx, () =>
        tx
          .select()
          .from(handovers)
          .where(and(eq(handovers.id, id), inBranches(actor, handovers.branchId)))
          .for("update"),
      );
      const isHis = file?.courierId === actor.id;
      if (!file || !(isHis || can(actor, "shipments.store"))) throw notFound("كشف العد");
      await run(tx, file);
      return read(tx, actor, id);
    });
  }
}

async function read(tx: Tx, actor: Actor, id: number): Promise<Handover> {
  const isCourier = !can(actor, "shipments.store") && !can(actor, "branches.read");
  const where = and(
    eq(handovers.id, id),
    inBranches(actor, handovers.branchId),
    isCourier ? eq(handovers.courierId, actor.id) : undefined,
  );
  const [row] = await readHandovers(tx, where, 1);
  if (!row) throw notFound("كشف العد");
  return fullHandover(tx, row);
}

async function assertWaitingAt(
  tx: Tx,
  {
    merchantId,
    storeId,
    branchId,
  }: { merchantId: number; storeId: number | null; branchId: number },
): Promise<void> {
  if (storeId !== null) {
    const [store] = await elevated(tx, () =>
      tx
        .select({ id: stores.id })
        .from(stores)
        .where(and(eq(stores.id, storeId), eq(stores.merchantId, merchantId))),
    );
    if (!store) throw invalidField("storeId", "المتجر غير موجود");
  }
  // عدّ أُرسل ولم يُؤكد بعد. يُنهى قبل أن يبدأ غيره
  const waiting = await elevated(tx, () =>
    tx.$count(
      handovers,
      and(
        isAt(handovers, { merchantId, storeId }),
        eq(handovers.branchId, branchId),
        eq(handovers.kind, "pickup"),
        IS_OPEN_FILE,
        ne(handovers.status, "counting"),
      ),
    ),
  );
  if (waiting > 0) throw waitsForMerchant();
}

const wrongKind = () => new AppError(409, "wrong_kind", "هذا الكشف من نوع آخر");
const waitsForMerchant = () =>
  new AppError(409, "waits_for_merchant", "أُرسل العدد، وينتظر تأكيد التاجر");

const log = (
  tx: Tx,
  meta: RequestMeta,
  actor: Actor,
  action: "handover.without_app" | "handover.called_off",
  { id, branchId, merchantId }: HandoverFile,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    ...{ actor, action, branchId, merchantId, after },
    entity: { id, label: `كشف ${id}` },
  });
