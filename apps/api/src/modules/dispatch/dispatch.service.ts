/** توزيع ما في مخزن الفرع على مندوبيه: اقتراح حسب المنطقة، والقرار لمدير الفرع */
import {
  type assignBody,
  type CourierRow,
  type Dispatch,
  type DispatchArea,
  isoDayOf,
  type suggestBody,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { areas, branches, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { courierRows } from "../courier-days/couriers.service.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";
import { cashRooms, fitting } from "./cash-room.ts";

/** كم يتسع له المندوب بعد ما يبقى معه وما وُزع عليه */
const roomOf = ({ load, held, mustReturn, planned }: CourierRow): number =>
  Math.max(0, load - (held - mustReturn) - planned);
const isWorking = ({ isActive, onLeave }: CourierRow): boolean => isActive && !onLeave;
const knows = ({ areas }: CourierRow, areaId: number): boolean =>
  areas.some(({ id }) => id === areaId);

/** في المخزن، وتُسلَّم من هذا الفرع في هذا اليوم أو قبله، وليست في كيس */
const readyIn = (branchId: number, day: string): SQL | undefined =>
  and(
    eq(shipments.currentBranchId, branchId),
    eq(shipments.status, "at_warehouse"),
    eq(shipments.direction, "forward"),
    eq(shipments.destinationBranchId, branchId),
    isNull(shipments.bagId),
    or(isNull(shipments.postponedTo), lte(shipments.postponedTo, day)),
  );

const inPlan = (courierId: string | null) =>
  courierId === null
    ? isNull(shipments.plannedCourierId)
    : eq(shipments.plannedCourierId, courierId);

export class DispatchService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, branchId: number, day: string): Promise<Dispatch> {
    return this.#db.asActor(actor, async (tx) => {
      await assertBranch(tx, actor, branchId);
      return (await read(tx, branchId, day)).plan;
    });
  }

  /** يوزع غير الموزع على من يعرف منطقته، وتتسع له حمولته ونقده. الباقي يقرره المدير */
  suggest(actor: Actor, { branchId, day }: z.output<typeof suggestBody>) {
    return this.#db.asActor(actor, async (tx) => {
      assertNotPast(day);
      await lockPlan(tx, branchId);
      await assertBranch(tx, actor, branchId);
      const { plan, waiting, cash } = await read(tx, branchId, day);
      const room = new Map(
        plan.areas.flatMap(({ candidates }) => candidates).map((c) => [c.courierId, c.room]),
      );
      let planned = 0;
      for (const { areaId, candidates } of plan.areas) {
        let left = waiting.get(areaId) ?? [];
        const able = candidates
          .filter(({ knowsArea }) => knowsArea)
          .sort((a, b) => (room.get(b.courierId) ?? 0) - (room.get(a.courierId) ?? 0));
        for (const { courierId } of able) {
          const cashRoom = cash.get(courierId) ?? 0;
          const count = Math.min(fitting(left, cashRoom), room.get(courierId) ?? 0);
          if (count === 0) continue;
          await move(tx, { branchId, day, areaId, from: null, to: courierId, count });
          room.set(courierId, (room.get(courierId) ?? 0) - count);
          cash.set(courierId, cashRoom - total(left.slice(0, count)));
          left = left.slice(count);
          planned += count;
        }
      }
      return { planned, unplanned: plan.unplanned - planned };
    });
  }

  /** المدير قد يتجاوز حمولة المندوب وحد نقده، ولا يوزع على مجاز أو متوقف */
  assign(actor: Actor, input: z.output<typeof assignBody>): Promise<{ moved: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId, areaId, courierId, fromCourierId, count, day } = input;
      assertNotPast(day);
      await lockPlan(tx, branchId);
      await assertBranch(tx, actor, branchId);
      if (courierId !== null) {
        const courier = (await courierRows(tx, branchId, day)).find(
          (row) => row.courierId === courierId,
        );
        if (!courier || !isWorking(courier)) {
          throw invalidField("courierId", "اختر مندوباً يعمل في هذا اليوم");
        }
      }
      const moved = await move(tx, {
        branchId,
        day,
        areaId,
        from: fromCourierId,
        to: courierId,
        count,
      });
      if (count !== undefined && moved < count) {
        throw new AppError(409, "plan_changed", "تغير التوزيع. راجعه من جديد");
      }
      return { moved };
    });
  }
}

const lockPlan = (tx: Tx, branchId: number) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('dispatch'), ${branchId})`);

function assertNotPast(day: string): void {
  if (day < isoDayOf(new Date())) throw invalidField("day", "اختر اليوم أو يوماً قادماً");
}

async function assertBranch(tx: Tx, actor: Actor, id: number): Promise<void> {
  const [branch] = await tx
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, id), branchesInScope(actor)));
  if (!branch) throw notFound("الفرع");
}

interface Move {
  branchId: number;
  day: string;
  areaId: number;
  from: string | null;
  to: string | null;
  count?: number | undefined;
}
/** الأقدم أولاً */
async function move(tx: Tx, { branchId, day, areaId, from, to, count }: Move): Promise<number> {
  const oldest = tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(and(readyIn(branchId, day), eq(shipments.areaId, areaId), inPlan(from)))
    .orderBy(asc(shipments.id))
    .for(SHIPMENT_LOCK);
  const ids = (await (count === undefined ? oldest : oldest.limit(count))).map(({ id }) => id);
  if (ids.length === 0) return 0;
  await tx.update(shipments).set({ plannedCourierId: to }).where(inArray(shipments.id, ids));
  return ids.length;
}

const total = (amounts: readonly number[]) => amounts.reduce((sum, amount) => sum + amount, 0);

interface Plan {
  plan: Dispatch;
  /** مبالغ ما بلا مندوب في كل منطقة، الأقدم أولاً كما يوزعها move */
  waiting: Map<number, number[]>;
  /** ما بقي لكل مندوب حتى حد نقده */
  cash: Map<string, number>;
}
async function read(tx: Tx, branchId: number, day: string): Promise<Plan> {
  const groups = await tx
    .select({
      areaId: areas.id,
      areaName: areas.name,
      courierId: shipments.plannedCourierId,
      count: sql<number>`count(*)::int`,
      amounts: sql<number[]>`array_agg(${shipments.codAmount}::float8 order by ${shipments.id})`,
    })
    .from(shipments)
    .innerJoin(areas, eq(areas.id, shipments.areaId))
    .where(readyIn(branchId, day))
    .groupBy(areas.id, areas.name, shipments.plannedCourierId)
    .orderBy(asc(areas.name));
  const couriers = await courierRows(tx, branchId, day);
  const names = new Map(couriers.map((row) => [row.courierId, row.courierName]));
  const working = couriers.filter(isWorking);

  const cash = await cashRooms(
    tx,
    branchId,
    couriers.map((row) => row.courierId),
  );
  const waiting = new Map(
    groups.filter((group) => group.courierId === null).map((g) => [g.areaId, g.amounts]),
  );

  const byArea = new Map<number, DispatchArea>();
  for (const { areaId, areaName, courierId, count, amounts } of groups) {
    const area = byArea.get(areaId) ?? {
      areaId,
      areaName,
      count: 0,
      amount: 0,
      unplanned: 0,
      planned: [],
      candidates: candidatesFor(working, areaId, waiting.get(areaId) ?? [], cash),
    };
    area.count += count;
    area.amount += total(amounts);
    if (courierId === null) area.unplanned += count;
    else {
      const courierName = names.get(courierId) ?? "مندوب سابق";
      area.planned.push({
        courierId,
        courierName,
        count,
        overCash: (cash.get(courierId) ?? 0) < 0,
      });
    }
    byArea.set(areaId, area);
  }
  const list = [...byArea.values()].sort((a, b) => b.unplanned - a.unplanned || b.count - a.count);
  const sum = (pick: (area: DispatchArea) => number) => total(list.map(pick));
  const plan = {
    total: sum(({ count }) => count),
    unplanned: sum((a) => a.unplanned),
    areas: list,
  };
  return { plan, waiting, cash };
}

/** من يتسع لها حمله ونقده أولاً، ثم من يعرف المنطقة، ثم الأوسع. والأول هو المقترح */
const candidatesFor = (
  couriers: CourierRow[],
  areaId: number,
  amounts: number[],
  cash: Map<string, number>,
): DispatchArea["candidates"] =>
  couriers
    .map((courier) => ({
      courierId: courier.courierId,
      courierName: courier.courierName,
      room: roomOf(courier),
      cashFull: fitting([amounts[0] ?? 1], cash.get(courier.courierId) ?? 0) === 0,
      knowsArea: knows(courier, areaId),
    }))
    .sort(
      (a, b) =>
        Number(fits(b)) - Number(fits(a)) ||
        Number(b.knowsArea) - Number(a.knowsArea) ||
        b.room - a.room,
    );
const fits = ({ room, cashFull }: DispatchArea["candidates"][number]): boolean =>
  room > 0 && !cashFull;
