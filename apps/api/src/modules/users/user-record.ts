/** المستخدم مع أسماء مكانه: قراءته وعرضه ووصفه في السجل */
import { can, canGrant, SCOPE_LABELS, type TargetPlace, type User } from "@dahab/shared";
import { eq, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { branches, regions, roles, stations, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";

type UserRow = typeof users.$inferSelect;
type RoleRow = typeof roles.$inferSelect;
export interface UserRecord {
  user: UserRow;
  role: RoleRow;
  branchName: string | null;
  branchRegionId: number | null;
  regionName: string | null;
  stationName: string | null;
}

const placementOf = (row: UserRecord): TargetPlace & { role: string } => ({
  role: row.user.role,
  scope: row.user.scope,
  regionId: row.user.regionId,
  branchId: row.user.branchId,
  branchRegionId: row.branchRegionId,
});

/** لا أحد يدير حسابه من هنا: يمنع رفع صلاحيته أو إقفال النظام على الإدارة بالخطأ */
export const canManage = (actor: Actor, row: UserRecord) =>
  can(actor, "users.write") && row.user.id !== actor.id && canGrant(actor, placementOf(row));

export const toView = (actor: Actor, row: UserRecord): User => ({
  id: row.user.id,
  fullName: row.user.fullName,
  phone: row.user.phone,
  role: row.role.key,
  roleLabel: row.role.label,
  requiresMfa: row.role.requiresMfa,
  scope: row.user.scope,
  regionId: row.user.regionId,
  regionName: row.regionName,
  branchId: row.user.branchId,
  branchName: row.branchName,
  stationId: row.user.stationId,
  stationName: row.stationName,
  isActive: row.user.isActive,
  mfaEnabled: row.user.mfaEnabledAt !== null,
  mustChangePassword: row.user.mustChangePassword,
  lastLoginAt: row.user.lastLoginAt?.toISOString() ?? null,
  createdAt: row.user.createdAt.toISOString(),
  manageable: canManage(actor, row),
});

export const describeUser = (row: UserRecord) => ({
  fullName: row.user.fullName,
  phone: row.user.phone,
  role: row.role.label,
  scope: SCOPE_LABELS[row.user.scope],
  region: row.regionName,
  branch: row.branchName,
  station: row.stationName,
  isActive: row.user.isActive,
});

export function selectUsers(tx: Tx, where: SQL | undefined) {
  return tx
    .select({
      user: users,
      role: roles,
      branchName: branches.name,
      branchRegionId: branches.regionId,
      regionName: regions.name,
      stationName: stations.name,
    })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .leftJoin(branches, eq(branches.id, users.branchId))
    .leftJoin(regions, eq(regions.id, users.regionId))
    .leftJoin(stations, eq(stations.id, users.stationId))
    .where(where);
}
