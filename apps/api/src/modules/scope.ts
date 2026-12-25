import { LATE_HOURS } from "@dahab/shared";
import { eq, getTableName, inArray, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { auditLog, branches, shipments, users } from "../db/schema.ts";
import type { Actor } from "../lib/actor.ts";

/**
 * شروط النطاق في السيرفر. القاعدة تفرض الشروط نفسها بشكل مستقل (انظر سياسات RLS في الترحيلات)،
 * فلا يكفي خطأ واحد في أي منهما لكشف بيانات فرع آخر.
 */
const nothing = sql`false`;

const branchIdsOfRegion = (regionId: number) =>
  sql`(select b.id from branches b where b.region_id = ${regionId})`;

export function branchesInScope(actor: Actor): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    return actor.regionId === null ? nothing : eq(branches.regionId, actor.regionId);
  }
  return actor.branchId === null ? nothing : eq(branches.id, actor.branchId);
}

export function usersInScope(actor: Actor): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    if (actor.regionId === null) return nothing;
    return or(
      eq(users.regionId, actor.regionId),
      inArray(users.branchId, branchIdsOfRegion(actor.regionId)),
    );
  }
  return actor.branchId === null ? nothing : eq(users.branchId, actor.branchId);
}

export function auditInScope(actor: Actor): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    if (actor.regionId === null) return nothing;
    return or(
      eq(auditLog.regionId, actor.regionId),
      inArray(auditLog.branchId, branchIdsOfRegion(actor.regionId)),
    );
  }
  return actor.branchId === null ? nothing : eq(auditLog.branchId, actor.branchId);
}

/** شرط نطاق لأي جدول فيه عمود فرع واحد */
export function inBranches(actor: Actor, column: PgColumn): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    return actor.regionId === null ? nothing : inArray(column, branchIdsOfRegion(actor.regionId));
  }
  return actor.branchId === null ? nothing : eq(column, actor.branchId);
}

/** الشحنة تخص كل فرع تمر به */
export const shipmentsInScope = (actor: Actor): SQL | undefined =>
  actor.scope === "company"
    ? undefined
    : or(
        inBranches(actor, shipments.originBranchId),
        inBranches(actor, shipments.destinationBranchId),
        inBranches(actor, shipments.currentBranchId),
        inBranches(actor, shipments.nextBranchId),
      );

/** اسم أي فرع، حتى خارج النطاق. لا يكشف غير الاسم */
export const branchNameOf = (column: PgColumn) =>
  sql<string>`(select d.name from branch_directory d where d.id = ${qualified(column)})`;

/** اسم العمود مع جدوله دائماً، لأن الاستعلام الفرعي قد يحمل عموداً بالاسم نفسه */
const qualified = (column: PgColumn) =>
  sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** مكتوبة بالحرف حتى تطابق فهرس الشحنات المفتوحة */
export const IS_OPEN = sql`${shipments.status} in
  ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`;

/** مفتوحة ولم تتغير حالتها منذ LATE_HOURS */
export const IS_LATE = sql`(${IS_OPEN}
  and ${shipments.statusChangedAt} < now() - make_interval(hours => ${LATE_HOURS}))`;
