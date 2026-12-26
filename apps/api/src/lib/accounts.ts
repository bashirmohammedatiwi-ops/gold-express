/** المستخدم كما هو الآن في القاعدة: دوره ومكانه. الموقوف، ومن أُوقف مكانه، لا يعمل باسمه شيء */
import { eq } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { branches, regions, roles, users } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";

export interface Account {
  user: typeof users.$inferSelect;
  role: typeof roles.$inferSelect;
  branch: typeof branches.$inferSelect | null;
  region: typeof regions.$inferSelect | null;
}

export function isActive({ user, branch, region }: Account): boolean {
  const placeStopped =
    (user.branchId !== null && !branch?.isActive) || (user.regionId !== null && !region?.isActive);
  return user.isActive && !placeStopped;
}

export const toActor = ({ user, role, branch }: Account): Actor => ({
  id: user.id,
  fullName: user.fullName,
  role: role.key,
  permissions: role.permissions,
  grants: role.grants,
  scope: user.scope,
  regionId: user.regionId,
  branchId: user.branchId,
  branchRegionId: branch?.regionId ?? null,
  stationId: user.stationId,
});

async function accountOf(tx: Tx, id: string): Promise<Account | undefined> {
  const [account] = await tx
    .select({ user: users, role: roles, branch: branches, region: regions })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .leftJoin(branches, eq(branches.id, users.branchId))
    .leftJoin(regions, eq(regions.id, users.regionId))
    .where(eq(users.id, id));
  return account;
}

/** لعمل بدأه المستخدم ويكمله السيرفر بعد انتهاء طلبه. null إذا لم يعد يعمل */
export async function loadActor(tx: Tx, id: string): Promise<Actor | null> {
  const account = await accountOf(tx, id);
  return account && isActive(account) ? toActor(account) : null;
}

/** ليُكتب باسمه ما فعله وهو يعمل، ولو توقف بعده */
export async function accountActor(tx: Tx, id: string): Promise<Actor> {
  const account = await accountOf(tx, id);
  if (!account) throw new Error(`no user ${id}`);
  return toActor(account);
}
