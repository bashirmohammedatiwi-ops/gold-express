import { eq, inArray, or, type SQL, sql } from "drizzle-orm";
import { auditLog, branches, users } from "../db/schema.ts";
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
