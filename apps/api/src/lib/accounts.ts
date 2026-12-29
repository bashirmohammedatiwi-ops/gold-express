/** المستخدم كما هو الآن في القاعدة: دوره ومكانه. الموقوف، ومن أُوقف مكانه، لا يعمل باسمه شيء */
import type { Permission } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { branchCovers, branches, regions, roles, users } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { COUNTING, COUNTS_IN_COVERS, COVER_IS_LIVE } from "./covers.ts";

export interface Account {
  user: typeof users.$inferSelect;
  role: typeof roles.$inferSelect;
  branch: typeof branches.$inferSelect | null;
  region: typeof regions.$inferSelect | null;
  /** ما يعدّه في تغطياته */
  inCovers: Permission[];
}

/** تغطية تعمل الآن: دورها وفرعها بدل دوره وفرعه */
export interface CoverAtWork {
  id: number;
  endsOn: string;
  role: typeof roles.$inferSelect;
  branch: typeof branches.$inferSelect;
}

export function isActive({ user, branch, region }: Account): boolean {
  const placeStopped =
    (user.branchId !== null && !branch?.isActive) || (user.regionId !== null && !region?.isActive);
  return user.isActive && !placeStopped;
}

/** بعمله الأصلي، أو بتغطيته وحدها. لا يجتمع الاثنان، فلا يصير نطاقه أكبر من أي منهما */
export function toActor(account: Account, cover: CoverAtWork | null = null): Actor {
  const { user, inCovers } = account;
  // من يغطي الآن يبقى عمله الأصلي عملاً آخر له
  const own = cover ? account.role.permissions.filter((one) => COUNTING.includes(one)) : [];
  const elsewhere = [...inCovers, ...own];
  const { role, branch } = cover ?? account;
  return {
    id: user.id,
    fullName: user.fullName,
    role: role.key,
    permissions: role.permissions,
    grants: role.grants,
    scope: cover ? "branch" : user.scope,
    regionId: cover ? null : user.regionId,
    branchId: branch?.id ?? null,
    branchRegionId: branch?.regionId ?? null,
    stationId: cover ? null : user.stationId,
    ...(cover && { coverId: cover.id }),
    ...(elsewhere.length > 0 && { elsewhere }),
  };
}

/** null إذا لم تبدأ، أو انتهت، أو توقف فرعها */
export async function coverAtWork(
  tx: Tx,
  userId: string,
  coverId: number,
): Promise<CoverAtWork | null> {
  const [found] = await tx
    .select({ id: branchCovers.id, endsOn: branchCovers.endsOn, role: roles, branch: branches })
    .from(branchCovers)
    .innerJoin(roles, eq(roles.key, branchCovers.role))
    .innerJoin(branches, eq(branches.id, branchCovers.branchId))
    .where(
      and(
        eq(branchCovers.id, coverId),
        eq(branchCovers.userId, userId),
        COVER_IS_LIVE,
        branches.isActive,
      ),
    );
  return found ?? null;
}

async function accountOf(tx: Tx, id: string): Promise<Account | undefined> {
  const [account] = await tx
    .select({
      user: users,
      role: roles,
      branch: branches,
      region: regions,
      inCovers: COUNTS_IN_COVERS,
    })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .leftJoin(branches, eq(branches.id, users.branchId))
    .leftJoin(regions, eq(regions.id, users.regionId))
    .where(eq(users.id, id));
  return account;
}

/** لعمل بدأه المستخدم ويكمله السيرفر بعد انتهاء طلبه، بالتغطية التي بدأه بها. null إذا لم يعد يعمل */
export async function loadActor(tx: Tx, id: string, coverId: number | null): Promise<Actor | null> {
  const account = await accountOf(tx, id);
  if (!account || !isActive(account)) return null;
  if (coverId === null) return toActor(account);
  const cover = await coverAtWork(tx, id, coverId);
  return cover && toActor(account, cover);
}

/** ليُكتب باسمه ما فعله وهو يعمل، ولو توقف بعده */
export async function accountActor(tx: Tx, id: string): Promise<Actor> {
  const account = await accountOf(tx, id);
  if (!account) throw new Error(`no user ${id}`);
  return toActor(account);
}
