/** توزيع ما في مخزن الفرع على مندوبيه: اقتراح حسب المنطقة، والقرار لمدير الفرع */
import type { assignBody, CourierRow, Dispatch, DispatchArea, suggestBody } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { areas, branches, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { courierRows } from "../courier-days/couriers.service.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";
import { type CashRooms, cashRooms, fitting } from "./cash-room.ts";
import { assertNotPast, isWorking, lockPlan, readyIn, roomOf } from "./plan-rules.ts";

/** المرتبون بترتيبهم، ثم من لا ترتيب له */
const byPriority = (a: { priority: number | null }, b: { priority: number | null }): number =>
  (a.priority ?? Number.MAX_SAFE_INTEGER) - (b.priority ?? Number.MAX_SAFE_INTEGER);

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

  /** يوزع غير الموزع على من يعرف منطقته بترتيبهم فيها، وتتسع له حمولته ونقده. الباقي يقرره المدير */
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
          .sort(
            (a, b) =>
              byPriority(a, b) || (room.get(b.courierId) ?? 0) - (room.get(a.courierId) ?? 0),
          );
        for (const { courierId } of able) {
          const count = Math.min(fitting(left, cash.of(courierId)), room.get(courierId) ?? 0);
          if (count === 0) continue;
          await move(tx, { branchId, day, areaId, from: null, to: courierId, count });
          room.set(courierId, (room.get(courierId) ?? 0) - count);
          cash.take(courierId, total(left.slice(0, count)));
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

export async function assertBranch(tx: Tx, actor: Actor, id: number): Promise<void> {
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
  cash: CashRooms;
}
async function read(tx: Tx, branchId: number, day: string): Promise<Plan> {
  const groups = await tx
    .select({
      areaId: areas.id,
      areaName: areas.name,
      isCenter: areas.isCenter,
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
  const known = new Map(couriers.map((row) => [row.courierId, row]));
  const working = couriers.filter(isWorking);

  const cash = await cashRooms(
    tx,
    branchId,
    couriers.map((row) => row.courierId),
  );
  const waiting = new Map(
    groups.filter((group) => group.courierId === null).map((g) => [g.areaId, g.amounts]),
  );

  const candidatesFor = candidateReader(working, cash, groups.length);
  const byArea = new Map<number, DispatchArea>();
  for (const { areaId, areaName, isCenter, courierId, count, amounts } of groups) {
    const area = byArea.get(areaId) ?? {
      areaId,
      areaName,
      isCenter,
      count: 0,
      amount: 0,
      unplanned: 0,
      planned: [],
      candidates: candidatesFor(areaId, waiting.get(areaId)?.[0] ?? 1),
    };
    area.count += count;
    area.amount += total(amounts);
    if (courierId === null) area.unplanned += count;
    else {
      const courier = known.get(courierId);
      area.planned.push({
        courierId,
        courierName: courier?.courierName ?? "مندوب سابق",
        mainName: courier?.main?.name ?? null,
        count,
        overCash: cash.of(courierId) < 0,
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

/** تُقرأ السعة المتاحة مرة لكل مندوب في هذه اللقطة فقط. عند الإسناد يُعاد فحص النقد المشترك بعد كل حركة. */
export function candidateReader(couriers: CourierRow[], cash: CashRooms, groupCount: number) {
  const rows = couriers.map((courier) => {
    const { areas, courierId, courierName } = courier;
    // البحث المباشر أقل كلفة في الخطط الصغيرة. لكل مندوب صف واحد لكل منطقة.
    const priorities =
      groupCount >= 8 && areas.length >= 8
        ? new Map(areas.map((area) => [area.id, area.priority]))
        : undefined;
    return {
      courierId,
      courierName,
      mainName: courier.main?.name ?? null,
      room: roomOf(courier),
      available: cash.of(courierId),
      areas,
      priorities,
    };
  });
  return (areaId: number, firstAmount: number): DispatchArea["candidates"] =>
    rows
      .map((row) => {
        // null يعرفها دون ترتيب، وundefined وحده يعني أنه لا يعرفها.
        const priority = row.priorities
          ? row.priorities.get(areaId)
          : row.areas.find((area) => area.id === areaId)?.priority;
        return {
          courierId: row.courierId,
          courierName: row.courierName,
          mainName: row.mainName,
          room: row.room,
          cashFull: row.available < firstAmount,
          knowsArea: priority !== undefined,
          priority: priority ?? null,
        };
      })
      .sort(
        (a, b) =>
          Number(fits(b)) - Number(fits(a)) ||
          Number(b.knowsArea) - Number(a.knowsArea) ||
          byPriority(a, b) ||
          b.room - a.room,
      );
}
const fits = ({ room, cashFull }: DispatchArea["candidates"][number]): boolean =>
  room > 0 && !cashFull;
