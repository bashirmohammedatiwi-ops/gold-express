/** يوم المندوب: يوافق على قائمته، ثم يُقفل أمام شاهد بعد أن يُعرف مكان كل شحنة */
import {
  type acceptDayBody,
  type CourierDay,
  can,
  type closeDayBody,
  counted,
  isoDayOf,
} from "@dahab/shared";
import { asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { courierDays, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { withoutPlace } from "../delivery-proof/delivery-place.ts";
import { takenBy } from "../handovers/courier-work.ts";
import { leaveWithManifest } from "../manifests/follow-manifests.ts";
import { branchName } from "../organization/branches.service.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { assertDayNotSettled, assertNoOpenCount, holdCourier } from "./duty.ts";
import {
  type CourierAtWork,
  courierNow,
  isKept,
  isListed,
  isOffered,
  isShown,
  keptSoFar,
  lockCourier,
  lockDispatchDay,
  viewHeld,
} from "./held.ts";
import { teamOf } from "./main-courier.ts";
import { allHeld, assertMayStay, dayClosed } from "./staying.ts";
import { settleUnplaced, unplacedOf } from "./unplaced.ts";

const stateOf = ({ day }: CourierAtWork): CourierDay["state"] => {
  if (day?.closedAt) return "closed";
  return day?.acceptedAt ? "working" : "not_started";
};

/** القفل بترتيب واحد في كل مكان: الشحنات، ثم المندوب. فلا تنتظر عمليتان إحداهما الأخرى */
async function lockWithHeld(tx: Tx, courierId: string): Promise<CourierAtWork> {
  await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(eq(shipments.holderUserId, courierId))
    .orderBy(asc(shipments.id))
    .for("update");
  return lockCourier(tx, courierId);
}

export class CourierDaysService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  get(actor: Actor, courierId: string): Promise<CourierDay> {
    return this.#db.asActor(actor, async (tx) => {
      assertMayRead(actor, courierId);
      return view(tx, actor, await lockCourier(tx, courierId));
    });
  }

  /** موافقة المندوب على العدد والمبلغ. ما بقي معه وحل موعده يبدأ زيارة جديدة */
  accept(actor: Actor, courierId: string, input: z.output<typeof acceptDayBody>) {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.id !== courierId && !can(actor, "couriers.witness")) throw forbidden();
      const courier = await lockWithHeld(tx, courierId);
      if (courier.day?.closedAt) throw dayClosed();
      if (courier.day && courier.day.day < today()) throw previousDayOpen(courier.day.day);
      const offered = (await allHeld(tx, courier)).filter(({ row }) => isOffered(row, courier));
      const amount = offered.reduce((sum, { row }) => sum + row.codAmount, 0);
      if (offered.length === 0) throw new AppError(409, "nothing_offered", "لا شيء ينتظر موافقته");
      if (offered.length !== input.count || amount !== input.amount) {
        throw new AppError(409, "list_changed", "تغيرت القائمة. راجع العدد والمبلغ من جديد");
      }
      for (const { row } of offered) {
        if (isListed(row, courier)) continue;
        await this.#operations.apply(tx, actor, row, { operation: "start_visit" }, courier.id);
      }
      const now = new Date();
      await tx
        .insert(courierDays)
        .values({
          courierId,
          branchId: courier.branchId,
          day: courier.place.today,
          acceptedAt: now,
          acceptedCount: input.count,
          acceptedAmount: input.amount,
        })
        .onConflictDoUpdate({
          target: [courierDays.courierId, courierDays.day],
          set: {
            acceptedAt: now,
            acceptedCount: (courier.day?.acceptedCount ?? 0) + input.count,
            acceptedAmount: (courier.day?.acceptedAmount ?? 0) + input.amount,
          },
        });
      await leaveWithManifest(tx, courierId, now);
      return view(tx, actor, await lockCourier(tx, courierId));
    });
  }

  /** مسحة الإقفال: تثبت أن الشحنة أمام الشاهد وتبقى مع المندوب. يستدعيها قسم المسح */
  async keep(tx: Tx, actor: Actor, row: ShipmentRow, courierId: string): Promise<ShipmentRow> {
    const courier = await lockCourier(tx, courierId);
    if (actor.id === courierId) throw forbidden("لا يشهد المندوب لنفسه");
    await assertMayStay(tx, courier, row);
    return this.#operations.apply(tx, actor, row, { operation: "keep" });
  }

  /** الشاهد يعدّ ما أمامه ويؤكده باسمه، وفيه ما مسحه المندوب بهاتفه */
  close(
    actor: Actor,
    courierId: string,
    { note, kept: seen }: z.output<typeof closeDayBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.id === courierId) throw forbidden("لا يشهد المندوب لنفسه");
      const courier = await lockWithHeld(tx, courierId);
      const { day } = courier;
      if (!day) throw new AppError(409, "day_not_started", "لم يبدأ المندوب يومه");
      if (day.closedAt) throw dayClosed();
      const rows = await allHeld(tx, courier);
      const left = rows.filter((held) => viewHeld(held, courier).needs !== null).length;
      if (left > 0) {
        throw new AppError(
          409,
          "day_not_ready",
          `بقيت ${counted(left, "shipment")} لم يُعرف مكانها أو نتيجتها`,
        );
      }
      const unplaced = (await unplacedOf(tx, courierId, true)).length;
      if (unplaced > 0) {
        const text = `وصلت من هاتفه ${unplaced} نتيجة لم تُقبل. يحسمها المشرف أولاً`;
        throw new AppError(409, "day_not_ready", text);
      }
      await assertNoOpenCount(tx, courierId, "ينهيه أو يعيده إلى المخزن قبل أن ينتهي يومه");
      const taken = await takenBy(tx, courierId);
      if (taken > 0) {
        const text = `معه ${counted(taken, "shipment")} من التجار. يمسحها المخزن قبل أن ينتهي يومه`;
        throw new AppError(409, "day_not_ready", text);
      }
      const kept = keptSoFar(rows, courier);
      if (kept.count !== seen) {
        throw new AppError(409, "kept_changed", `تبقى معه الآن ${kept.count}. عدّها أمامك من جديد`);
      }
      for (const { row } of rows) {
        if (isKept(row, courier)) continue;
        if (isShown(row, courier)) {
          const input = { operation: "keep", note: "مسحها المندوب بهاتفه" } as const;
          await this.#operations.apply(tx, actor, row, input);
        }
      }
      await tx
        .update(courierDays)
        .set({
          closedAt: new Date(),
          witnessId: actor.id,
          witnessName: actor.fullName,
          keptCount: kept.count,
          keptValue: kept.total,
          note,
        })
        .where(eq(courierDays.id, day.id));
      await leaveWithManifest(tx, courierId, new Date());
      await writeAudit(tx, meta, {
        actor,
        action: "courier.day_closed",
        entity: { id: courierId, label: courier.fullName },
        branchId: courier.branchId,
        after: { day: day.day, kept: kept.count, value: kept.total, note },
      });
    });
  }

  /** عرف المشرف ما حدث وصحح الشحنة بعملياتها، ويكتب ما وجده */
  settle(
    actor: Actor,
    { courierId, id }: { courierId: string; id: number },
    note: string | null,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      if (!note) throw invalidField("note", "اكتب ما حدث للشحنة");
      const courier = await lockCourier(tx, courierId);
      const { number } = await settleUnplaced(tx, actor, courierId, id, note);
      await writeAudit(tx, meta, {
        actor,
        action: "courier.result_settled",
        entity: { id: courierId, label: courier.fullName },
        branchId: courier.branchId,
        after: { number, reason: note },
      });
    });
  }

  /** أُقفل بالخطأ، أو ظهرت شحنة بعده. يحتاج المشرف وسبباً */
  reopen(actor: Actor, courierId: string, note: string | null, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const courier = await lockCourier(tx, courierId);
      if (!courier.day?.closedAt) throw new AppError(409, "day_open", "يومه مفتوح");
      if (!note) throw invalidField("note", "اكتب السبب");
      await tx
        .update(courierDays)
        .set({
          closedAt: null,
          witnessId: null,
          witnessName: null,
          keptCount: null,
          keptValue: null,
        })
        .where(eq(courierDays.id, courier.day.id));
      await writeAudit(tx, meta, {
        actor,
        action: "courier.day_reopened",
        entity: { id: courierId, label: courier.fullName },
        branchId: courier.branchId,
        after: { day: courier.day.day, reason: note },
      });
    });
  }
}

const today = () => isoDayOf(new Date());
const previousDayOpen = (day: string) =>
  new AppError(409, "previous_day_open", `لم ينتهِ يومه السابق (${day}). أنهِه أولاً`);

function assertMayRead(actor: Actor, courierId: string): void {
  if (
    actor.id !== courierId &&
    !can(actor, "couriers.witness") &&
    !can(actor, "branches.read") &&
    !can(actor, "couriers.supervise")
  ) {
    throw forbidden();
  }
}

/** من تحته، ويوم كل منهم كما هو الآن */
async function teamDays(tx: Tx, mainId: string): Promise<CourierDay["team"]> {
  const team: CourierDay["team"] = [];
  for (const { id } of await teamOf(tx, mainId)) {
    const courier = await courierNow(tx, id);
    team.push({ courierId: id, courierName: courier.fullName, state: stateOf(courier) });
  }
  return team;
}

async function view(tx: Tx, actor: Actor, courier: CourierAtWork): Promise<CourierDay> {
  const { day, place } = courier;
  // المبلغ الذي وافق عليه ناقص ما بقي معه يكشف ما قبضه
  const hidden = actor.id !== courier.id && countsCash(actor);
  const rows = await allHeld(tx, courier);
  const held = rows.map((row) => viewHeld(row, courier));
  const offered = day?.closedAt ? [] : rows.filter(({ row }) => isOffered(row, courier));
  const fresh = offered.filter(({ row }) => isListed(row, courier)).length;
  const unplaced = await unplacedOf(tx, courier.id, hidden);
  const needing = (need: string) => held.filter(({ needs }) => needs === need).length;
  return {
    courierId: courier.id,
    courierName: courier.fullName,
    main: courier.main,
    team: await teamDays(tx, courier.id),
    branchId: courier.branchId,
    branchName: await branchName(tx, courier.branchId),
    day: place.today,
    state: stateOf(courier),
    offer: {
      fresh,
      kept: offered.length - fresh,
      amount: offered.reduce((sum, { row }) => sum + row.codAmount, 0),
    },
    acceptedAt: day?.acceptedAt?.toISOString() ?? null,
    acceptedCount: day?.acceptedAt ? day.acceptedCount : null,
    acceptedAmount: day?.acceptedAt && !hidden ? day.acceptedAmount : null,
    closedAt: day?.closedAt?.toISOString() ?? null,
    witnessName: day?.witnessName ?? null,
    blockers: {
      result: needing("result"),
      return: needing("return"),
      scan: needing("scan"),
      unplaced: unplaced.length,
      taken: await takenBy(tx, courier.id),
    },
    withoutPlace: await withoutPlace(tx, courier.id, place.today),
    held,
    unplaced,
  };
}

/** من تصله شحنة يبدأ يومه، حتى لو لم يوافق بعد، فلا يُنسى إقفاله. والتصحيح قبل الإقفال فقط */
export async function followDays(
  tx: Tx,
  { type, before, after }: ShipmentHappening,
): Promise<void> {
  if (type === "correct_delivery" && before && after.holderUserId !== null) {
    await holdCourier(tx, after.holderUserId);
    return assertDayNotSettled(tx, after.holderUserId, before.statusChangedAt);
  }
  if ((type !== "go_out" && type !== "hand_over") || after.holderUserId === null) return;
  const courierId = after.holderUserId;
  const { day, branchId, today, closedAt } = await lockDispatchDay(tx, courierId);
  if (closedAt) throw dayClosed();
  if (day && day < today) throw previousDayOpen(day);
  if (day) return;
  onlyRow(await tx.insert(courierDays).values({ courierId, branchId, day: today }).returning());
}
