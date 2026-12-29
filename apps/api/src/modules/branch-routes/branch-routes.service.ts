/** المسارات بين الفروع: من يحمل، وكم يكلّف الشركة، ومتى يخرج */
import {
  type BranchRoute,
  type BranchRouteList,
  type branchRouteBody,
  type branchRouteCreateBody,
  type branchRouteListQuery,
  CARRIED_BY,
  can,
  daysSaid,
} from "@dahab/shared";
import { and, asc, eq, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branchRoutes, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { PAGE } from "../../lib/page.ts";
import { branchNameOf, inBranches, openBranchName } from "../../lib/scope.ts";
import { courierAt } from "../shipments/operations.service.ts";

type RouteRow = typeof branchRoutes.$inferSelect;
export type RouteInput = z.output<typeof branchRouteCreateBody>;

/** الكلفة سر الشركة عمن يحمّل ويمسح. يراها من يرى مالها، ومن يكتبها */
export const seesTripCosts = (actor: Actor): boolean =>
  can(actor, "money.read") || can(actor, "cash.approve") || can(actor, "branches.write");

const COLUMNS = {
  id: branchRoutes.id,
  fromBranchId: branchRoutes.fromBranchId,
  fromBranchName: branchNameOf(branchRoutes.fromBranchId),
  toBranchId: branchRoutes.toBranchId,
  toBranchName: branchNameOf(branchRoutes.toBranchId),
  carriedBy: branchRoutes.carriedBy,
  haulerName: branchRoutes.haulerName,
  driverId: branchRoutes.driverId,
  /** فرع الوصول لا يرى موظفي فرع الانطلاق، فيأتيه فارغاً */
  driverName: users.fullName,
  costCenter: branchRoutes.costCenter,
  costOutskirts: branchRoutes.costOutskirts,
  costTrip: branchRoutes.costTrip,
  days: branchRoutes.days,
  leavesAt: branchRoutes.leavesAt,
  hours: branchRoutes.hours,
  isActive: branchRoutes.isActive,
};

export const listRoutes = (
  db: Db,
  actor: Actor,
  query: z.output<typeof branchRouteListQuery>,
  size = PAGE,
): Promise<BranchRouteList> =>
  db.asActor(actor, async (tx) => {
    const { branchId, fromBranchId, toBranchId, carriedBy, page } = query;
    const where = and(
      actor.scope === "company"
        ? undefined
        : or(
            inBranches(actor, branchRoutes.fromBranchId),
            inBranches(actor, branchRoutes.toBranchId),
          ),
      branchId
        ? or(eq(branchRoutes.fromBranchId, branchId), eq(branchRoutes.toBranchId, branchId))
        : undefined,
      fromBranchId ? eq(branchRoutes.fromBranchId, fromBranchId) : undefined,
      toBranchId ? eq(branchRoutes.toBranchId, toBranchId) : undefined,
      carriedBy && eq(branchRoutes.carriedBy, carriedBy),
    );
    const rows = await tx
      .select(COLUMNS)
      .from(branchRoutes)
      .leftJoin(users, eq(users.id, branchRoutes.driverId))
      .where(where)
      .orderBy(asc(COLUMNS.fromBranchName), asc(COLUMNS.toBranchName))
      .limit(size)
      .offset((page - 1) * size);
    const hidden = { costCenter: null, costOutskirts: null, costTrip: null };
    const items: BranchRoute[] = seesTripCosts(actor)
      ? rows
      : rows.map((row) => ({ ...row, ...hidden }));
    return { items, total: await tx.$count(branchRoutes, where) };
  });

/** الذهاب، ومعه الرجوع إن طُلب. إن كان أحدهما مضافاً لا يُضاف شيء */
export const createRoutes = (db: Db, actor: Actor, input: RouteInput, meta: RequestMeta) =>
  db.asActor(actor, async (tx) => {
    const id = await addRoute(tx, actor, input, meta);
    if (input.bothWays) {
      const { fromBranchId: toBranchId, toBranchId: fromBranchId } = input;
      await addRoute(tx, actor, { ...input, fromBranchId, toBranchId, driverId: null }, meta);
    }
    return { id };
  });

/** سطر واحد باتجاه واحد. يستعملها فتح الفرع أيضاً */
export async function addRoute(
  tx: Tx,
  actor: Actor,
  { bothWays: _, ...input }: RouteInput,
  meta: RequestMeta,
): Promise<number> {
  const { fromBranchId, toBranchId, driverId } = input;
  if (fromBranchId === toBranchId) throw invalidField("toBranchId", "اختر فرعاً آخر");
  const ends: string[] = [];
  for (const [field, id] of [
    ["fromBranchId", fromBranchId],
    ["toBranchId", toBranchId],
  ] as const) {
    const name = await openBranchName(tx, id);
    if (name === null) throw invalidField(field, "الفرع غير موجود أو متوقف");
    ends.push(name);
  }
  if (driverId) await courierAt(tx, driverId, fromBranchId, "driverId");
  const row = onlyRow(await tx.insert(branchRoutes).values(input).returning());
  await writeAudit(tx, meta, {
    actor,
    action: "route.created",
    entity: { id: row.id, label: `من ${ends[0]} إلى ${ends[1]}` },
    branchId: fromBranchId,
    after: await describe(tx, row),
  });
  return row.id;
}

/** ما انطلق قبل التعديل حُسبت كلفته يومها، فلا تتغير */
export const updateRoute = (
  db: Db,
  actor: Actor,
  id: number,
  input: z.output<typeof branchRouteBody>,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const [before] = await tx
      .select({
        row: branchRoutes,
        from: branchNameOf(branchRoutes.fromBranchId),
        to: branchNameOf(branchRoutes.toBranchId),
      })
      .from(branchRoutes)
      .where(eq(branchRoutes.id, id))
      .for("update");
    if (!before) throw notFound("المسار");
    const { row, from, to } = before;
    if (input.driverId && input.driverId !== row.driverId) {
      await courierAt(tx, input.driverId, row.fromBranchId, "driverId");
    }
    const diff = changes(await describe(tx, row), await describe(tx, { ...row, ...input }));
    if (!diff) return;
    await tx.update(branchRoutes).set(input).where(eq(branchRoutes.id, id));
    await writeAudit(tx, meta, {
      actor,
      action: "route.updated",
      entity: { id, label: `من ${from} إلى ${to}` },
      branchId: row.fromBranchId,
      ...diff,
    });
  });

async function describe(tx: Tx, route: RouteRow) {
  const { rows } = await tx.execute<{ name: string }>(
    sql`select full_name as name from ${users} where ${users.id} = ${route.driverId}`,
  );
  return {
    carrier: route.haulerName ?? CARRIED_BY[route.carriedBy],
    driver: rows[0]?.name ?? null,
    costCenter: route.costCenter,
    costOutskirts: route.costOutskirts,
    costTrip: route.costTrip,
    leavesOn: daysSaid(route.days),
    leavesAt: route.leavesAt,
    hours: route.hours,
    isActive: route.isActive,
  };
}
