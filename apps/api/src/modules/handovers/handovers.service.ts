/** كشف العد من جهتنا: المندوب يعد عند التاجر، والمخزن يخرج الرواجع ويتابعها حتى تُؤكد */
import { can, type Handover, type packingCheckBody, type valueCheckBody } from "@dahab/shared";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { handovers, pickups } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { normalizeCode } from "../../lib/parcel-code.ts";
import { inBranches } from "../../lib/scope.ts";
import { findParcel } from "../scans/find-parcel.ts";
import { courierAt, type OperationsService } from "../shipments/operations.service.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import { callOff, finish, giveTo, IS_OPEN_FILE, openFile, sendFile } from "./handover-file.ts";
import { addItem, assertMayMove, type HandoverFile, takeOut } from "./handover-items.ts";
import { itemsFor, readHandovers } from "./handover-view.ts";
import {
  agreedInPerson,
  askManager,
  askPacking,
  leaveAside,
  standsAside,
} from "./pickup-checks.ts";
import { findPlace, isAt, type MerchantPlace, type Place } from "./places.ts";
import { HANDOVER_READERS, HANDOVER_WORKERS } from "./readers.ts";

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

  /** يبدأ العد عند التاجر، ولو لم يطلبه أحد. وإذا كان الطلب لغيره صار له */
  startPickup(courier: Actor, place: MerchantPlace): Promise<{ id: number }> {
    return this.#db.asActor(courier, async (tx) => {
      const { branchId } = courier;
      if (branchId === null) throw forbidden("العد عمل مندوب في فرع");
      // شحناته وزبائنه لفرعه وحده
      if ((await findPlace(tx, place))?.branchId !== branchId) throw notFound("المكان");
      await assertNoneWaits(tx, { ...place, branchId });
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
          .where(
            and(isAt(pickups, place), eq(pickups.branchId, branchId), isNull(pickups.endedAt)),
          ),
      );
      return { id: file.id };
    });
  }

  /** عند تاجر لم يطلب مندوباً: أول ملصق يعرّف مكانه، ويدخل كشفه */
  async startByLabel(courier: Actor, code: string): Promise<{ id: number }> {
    const { merchantId, storeId } = await this.#db.asActor(courier, async (tx) => {
      const row = await findParcel(tx, courier, normalizeCode(code));
      await assertMayMove(tx, courier, "pickup", row);
      return row;
    });
    const { id } = await this.startPickup(courier, { merchantId, storeId });
    await this.scan(courier, id, code);
    return { id };
  }

  scan(courier: Actor, id: number, code: string): Promise<Handover> {
    return this.#byCourier(courier, id, async (tx, file) => {
      if (file.status !== "counting") throw waitsForMerchant();
      const row = await findParcel(tx, courier, normalizeCode(code));
      if (!(await standsAside(tx, courier, file, row))) await addItem(tx, courier, file, row);
    });
  }

  /** تغليفها ضعيف: تخرج من العدد حتى يجيب التاجر */
  askPacking(courier: Actor, id: number, { number, photoId }: z.output<typeof packingCheckBody>) {
    return this.#onParcel(courier, id, number, (tx, file, row) =>
      askPacking(tx, courier, file, row, photoId),
    );
  }

  askManager(
    courier: Actor,
    id: number,
    { number, photoId, seal }: z.output<typeof valueCheckBody>,
  ) {
    return this.#onParcel(courier, id, number, (tx, file, row) =>
      askManager(tx, courier, file, row, { photo: photoId, seal }),
    );
  }

  /** التاجر بلا تطبيق، ووافق أن تُرسل بتغليفها */
  packingAgreed(courier: Actor, id: number, number: string, name: string) {
    return this.#onParcel(courier, id, number, (tx, file, row) =>
      agreedInPerson(tx, file, row, name),
    );
  }

  leave(courier: Actor, id: number, number: string): Promise<Handover> {
    return this.#onParcel(courier, id, number, (tx, file, row) =>
      leaveAside(tx, file, row, courier),
    );
  }

  unscan(courier: Actor, id: number, number: string): Promise<Handover> {
    return this.#onParcel(courier, id, number, (tx, file, row) => takeOut(tx, file.id, row.id));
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

  /**
   * التاجر بلا تطبيق: يُكتب اسم من عدّ معنا، ويظهر ذلك في الكشف وفي السجل.
   * والراجع لا يؤكده من حمله، بل المخزن أو المشرف.
   */
  withoutApp(actor: Actor, id: number, name: string, meta: RequestMeta): Promise<Handover> {
    return this.#change(actor, id, async (tx, file) => {
      if (file.kind === "return" && (file.courierId === actor.id || !isWorker(actor))) {
        throw forbidden("يؤكده التاجر من تطبيقه، أو المخزن أو المشرف في فرعك");
      }
      if (!(await finish(tx, this.#operations, file, { memberId: null, name }))) return;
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

  /** شحنة أمامه وهو يعدّ */
  #onParcel(
    courier: Actor,
    id: number,
    number: string,
    run: (tx: Tx, file: HandoverFile, row: ShipmentRow) => Promise<unknown>,
  ): Promise<Handover> {
    return this.#byCourier(courier, id, async (tx, file) => {
      if (file.status !== "counting") throw waitsForMerchant();
      await run(tx, file, await lockShipment(tx, courier, number));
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

  /** من يعمل عليه: مندوبه، أو مخزن فرعه ومشرفه */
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
      if (!file || !(isHis || isWorker(actor))) throw notFound("كشف العد");
      await run(tx, file);
      return read(tx, actor, id);
    });
  }
}

async function read(tx: Tx, actor: Actor, id: number): Promise<Handover> {
  const isCourier = !HANDOVER_READERS.some((permission) => can(actor, permission));
  const where = and(
    eq(handovers.id, id),
    inBranches(actor, handovers.branchId),
    isCourier ? eq(handovers.courierId, actor.id) : undefined,
  );
  const [row] = await readHandovers(tx, where, 1);
  if (!row) throw notFound("كشف العد");
  return { ...row, ...(await itemsFor(tx, actor, row)) };
}

/** عدّ أُرسل ولم يُؤكد بعد. يُنهى قبل أن يبدأ غيره */
async function assertNoneWaits(tx: Tx, place: Place): Promise<void> {
  const waiting = await elevated(tx, () =>
    tx.$count(
      handovers,
      and(
        isAt(handovers, place),
        eq(handovers.branchId, place.branchId),
        eq(handovers.kind, "pickup"),
        IS_OPEN_FILE,
        ne(handovers.status, "counting"),
      ),
    ),
  );
  if (waiting > 0) throw waitsForMerchant();
}

const isWorker = (actor: Actor) => HANDOVER_WORKERS.some((permission) => can(actor, permission));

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
