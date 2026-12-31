/** مندوبو الفرع في جدول واحد: يومهم وما معهم، وحمولتهم ومناطقهم وإجازاتهم */
import {
  type CourierLeave,
  type CourierRow,
  type courierSetupBody,
  isOnLeave,
  isoDayOf,
  type leaveBody,
  nextWorkDay,
} from "@dahab/shared";
import { and, asc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  branches,
  courierAreas,
  courierLeaves,
  courierSetups,
  shipments,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope, usersInScope } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { courierAt } from "../shipments/operations.service.ts";
import { holdCourier } from "./duty.ts";
import { type CourierAtWork, couriersOfBranch, type HeldRow, heldBy, viewHeld } from "./held.ts";

interface Setup {
  load: number | null;
  areas: CourierRow["areas"];
  planned: number;
}

async function setupsOf(tx: Tx, ids: string[]): Promise<Map<string, Setup>> {
  const setups = new Map<string, Setup>(
    ids.map((id) => [id, { load: null, areas: [], planned: 0 }]),
  );
  if (ids.length === 0) return setups;
  for (const { courierId, load } of await tx
    .select()
    .from(courierSetups)
    .where(inArray(courierSetups.courierId, ids))) {
    const setup = setups.get(courierId);
    if (setup) setup.load = load;
  }
  for (const { courierId, ...area } of await tx
    .select({
      ...{ courierId: courierAreas.courierId, priority: courierAreas.priority },
      ...{ id: areas.id, name: areas.name },
    })
    .from(courierAreas)
    .innerJoin(areas, eq(areas.id, courierAreas.areaId))
    .where(inArray(courierAreas.courierId, ids))
    .orderBy(asc(areas.name))) {
    setups.get(courierId)?.areas.push(area);
  }
  for (const { courierId, count } of await tx
    .select({ courierId: shipments.plannedCourierId, count: sql<number>`count(*)::int` })
    .from(shipments)
    .where(inArray(shipments.plannedCourierId, ids))
    .groupBy(shipments.plannedCourierId)) {
    const setup = courierId && setups.get(courierId);
    if (setup) setup.planned = count;
  }
  return setups;
}

/** كما في فلتر الشحنات withCourierHours، فيفتح الرقم ما عدّه */
const isHeldLong = ({ wentOutAt }: HeldRow["row"], hours: number): boolean =>
  wentOutAt !== null && Date.now() - wentOutAt.getTime() > hours * 3_600_000;

function rowOf(
  courier: CourierAtWork,
  held: HeldRow[],
  setup: Setup,
  branch: string,
  onDay: string,
): CourierRow {
  const { place, day } = courier;
  const seen = held.map((row) => viewHeld(row, courier));
  // خانة لكل يوم من مدة البقاء، وأخيرة لما بعدها
  const ages = Array.from({ length: place.rules.keepDays + 1 }, () => 0);
  for (const { dayNumber } of seen) {
    const slot = Math.min(dayNumber, ages.length) - 1;
    ages[slot] = (ages[slot] ?? 0) + 1;
  }
  return {
    courierId: courier.id,
    courierName: courier.fullName,
    main: courier.main,
    branchName: branch,
    isActive: courier.isActive,
    state: day?.closedAt ? "closed" : day?.acceptedAt ? "working" : "not_started",
    day: day?.day ?? null,
    onLeave: isOnLeave(courier, onDay),
    leavesNext: !courier.isActive || isOnLeave(courier, nextWorkDay(place.today, place.calendar)),
    held: seen.length,
    heldValue: seen.reduce((sum, { value }) => sum + value, 0),
    kept: seen.filter(({ isKept }) => isKept).length,
    heldLong: held.filter(({ row }) => isHeldLong(row, place.rules.withCourierHours)).length,
    longHours: place.rules.withCourierHours,
    mustReturn: seen.filter(({ mustReturn }) => mustReturn !== null).length,
    ages,
    planned: setup.planned,
    load: setup.load ?? place.rules.courierLoad,
    ownLoad: setup.load,
    areas: setup.areas,
  };
}

/** من يعمل، ومن أُوقف وما زال معه شيء. onDay اليوم الذي نسأل عن إجازاته، وonly مندوب واحد منهم */
export async function courierRows(
  tx: Tx,
  branchId: number,
  onDay = isoDayOf(new Date()),
  only?: string,
): Promise<CourierRow[]> {
  const [branch] = await tx
    .select({ name: branches.name })
    .from(branches)
    .where(eq(branches.id, branchId));
  if (!branch) throw notFound("الفرع");
  const couriers = await couriersOfBranch(tx, branchId, only);
  const his = only === undefined ? undefined : eq(shipments.holderUserId, only);
  const held = new Map<string, HeldRow[]>();
  for (const row of await heldBy(tx, and(eq(shipments.currentBranchId, branchId), his))) {
    const id = row.row.holderUserId;
    if (id) held.set(id, [...(held.get(id) ?? []), row]);
  }
  const setups = await setupsOf(
    tx,
    couriers.map(({ id }) => id),
  );
  return couriers.flatMap((courier) => {
    const mine = held.get(courier.id) ?? [];
    const setup = setups.get(courier.id);
    if (!setup || (!courier.isActive && mine.length === 0)) return [];
    return [rowOf(courier, mine, setup, branch.name, onDay)];
  });
}

export const courierInScope = async (tx: Tx, actor: Actor, id: string) => {
  const [user] = await tx
    .select({ branchId: users.branchId })
    .from(users)
    .where(and(eq(users.id, id), usersInScope(actor)));
  if (!user || user.branchId === null) throw notFound("المندوب");
  return { ...(await courierAt(tx, id, user.branchId)), branchId: user.branchId };
};

export class CouriersService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, branchId: number, day?: string): Promise<CourierRow[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
      return courierRows(tx, branchId, day);
    });
  }

  setUp(
    actor: Actor,
    courierId: string,
    { load, areaIds }: z.output<typeof courierSetupBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const courier = await courierInScope(tx, actor, courierId);
      const ids = [...new Set(areaIds)];
      const known =
        ids.length === 0
          ? []
          : await tx
              .select({ id: areas.id, name: areas.name })
              .from(areas)
              .where(and(inArray(areas.id, ids), eq(areas.branchId, courier.branchId)))
              .orderBy(asc(areas.name));
      if (known.length !== ids.length) throw invalidField("areaIds", "منطقة ليست من مناطق الفرع");
      const before = (await setupsOf(tx, [courierId])).get(courierId);
      await tx
        .insert(courierSetups)
        .values({ courierId, load })
        .onConflictDoUpdate({ target: courierSetups.courierId, set: { load } });
      // ما بقي من مناطقه يبقى ترتيبه فيه
      await tx
        .delete(courierAreas)
        .where(and(eq(courierAreas.courierId, courierId), notInArray(courierAreas.areaId, ids)));
      if (known.length > 0) {
        await tx
          .insert(courierAreas)
          .values(known.map(({ id }) => ({ courierId, areaId: id })))
          .onConflictDoNothing();
      }
      const names = (list: { name: string }[]) => list.map(({ name }) => name).join("، ");
      await writeAudit(tx, meta, {
        actor,
        action: "courier.setup",
        entity: { id: courierId, label: courier.fullName },
        branchId: courier.branchId,
        before: before ? { load: before.load, areas: names(before.areas) } : null,
        after: { load, areas: names(known) },
      });
    });
  }

  /** الحالية والقادمة */
  leaves(actor: Actor, branchId: number): Promise<CourierLeave[]> {
    return this.#db.asActor(actor, async (tx) => {
      const { today } = await workplaceOf(tx, branchId);
      return tx
        .select({
          id: courierLeaves.id,
          courierId: courierLeaves.courierId,
          courierName: users.fullName,
          from: courierLeaves.from,
          to: courierLeaves.to,
          note: courierLeaves.note,
        })
        .from(courierLeaves)
        .innerJoin(users, eq(users.id, courierLeaves.courierId))
        .where(and(eq(users.branchId, branchId), usersInScope(actor), gte(courierLeaves.to, today)))
        .orderBy(asc(courierLeaves.from), asc(users.fullName));
    });
  }

  addLeave(
    actor: Actor,
    courierId: string,
    input: z.output<typeof leaveBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const courier = await courierInScope(tx, actor, courierId);
      await holdCourier(tx, courierId);
      const [before] = await tx
        .select({ id: courierLeaves.id })
        .from(courierLeaves)
        .where(
          and(
            eq(courierLeaves.courierId, courierId),
            eq(courierLeaves.from, input.from),
            eq(courierLeaves.to, input.to),
          ),
        );
      if (before) return before;
      const saved = onlyRow(
        await tx
          .insert(courierLeaves)
          .values({ courierId, ...input })
          .returning({ id: courierLeaves.id }),
      );
      await writeAudit(tx, meta, {
        actor,
        action: "courier.leave_added",
        entity: { id: courierId, label: courier.fullName },
        branchId: courier.branchId,
        after: { ...input },
      });
      return saved;
    });
  }

  removeLeave(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [gone] = await tx.delete(courierLeaves).where(eq(courierLeaves.id, id)).returning();
      if (!gone) throw notFound("الإجازة");
      const courier = await courierInScope(tx, actor, gone.courierId);
      await writeAudit(tx, meta, {
        actor,
        action: "courier.leave_removed",
        entity: { id: gone.courierId, label: courier.fullName },
        branchId: courier.branchId,
        before: { from: gone.from, to: gone.to },
      });
    });
  }
}
