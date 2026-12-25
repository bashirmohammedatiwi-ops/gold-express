/** من يستلم عملاً في فرع: من يملك صلاحيته وعنده أقل منه. إذا لم يوجد ينتقل إلى من فوقه */
import { type Permission, TOP_LEVEL } from "@dahab/shared";
import { and, asc, eq, notInArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client.ts";
import { branches, roles, users } from "../db/schema/index.ts";
import { holdersOf } from "./roles.ts";

export interface Post {
  /** كما في ESCALATION_LEVELS */
  level: number;
  ownerId: string | null;
  ownerName: string | null;
}

interface Wanted {
  /** null لما يحدث في الإدارة العامة */
  branchId: number | null;
  level: number;
  permissionAt: (level: number) => Permission;
  /** يلزمه في كل درجة */
  always?: Permission;
  except: readonly (string | null)[];
  /** كم عنده الآن */
  load: SQL;
}

/** يُنادى بصلاحية النظام: من فوق الفرع خارج نطاق من يفتحها */
export async function findOwner(tx: Tx, wanted: Wanted): Promise<Post> {
  for (let level = wanted.level; level <= TOP_LEVEL; level++) {
    const owner = await ownerAt(tx, level, wanted);
    if (owner) return { level, ownerId: owner.id, ownerName: owner.fullName };
  }
  return { level: TOP_LEVEL, ownerId: null, ownerName: null };
}

async function ownerAt(tx: Tx, level: number, wanted: Wanted) {
  const { branchId, permissionAt, always, except, load } = wanted;
  const place = placeOf(level, branchId);
  if (!place) return undefined;
  const excluded = except.filter((id) => id !== null);
  const [owner] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(
      and(
        users.isActive,
        place,
        holdersOf(permissionAt(level)),
        always && holdersOf(always),
        excluded.length > 0 ? notInArray(users.id, excluded) : undefined,
      ),
    )
    // العمل اليومي لأصحابه، والمدير بعدهم
    .orderBy(sql`'cases.decide' = any (${roles.permissions})`, load, asc(users.id))
    .limit(1);
  return owner;
}

function placeOf(level: number, branchId: number | null): SQL | undefined {
  if (level === TOP_LEVEL) return eq(users.scope, "company");
  if (branchId === null) return undefined;
  if (level < TOP_LEVEL - 1) return and(eq(users.scope, "branch"), eq(users.branchId, branchId));
  return and(
    eq(users.scope, "region"),
    sql`${users.regionId} = (select ${branches.regionId} from ${branches}
      where ${branches.id} = ${branchId})`,
  );
}

/** يعمل في هذا المكان أو فوقه، وما زال يملك الصلاحية */
export const worksAt = (
  ownerId: PgColumn,
  permission: Permission,
  [branchId, ...others]: [PgColumn, ...PgColumn[]],
): SQL =>
  sql`exists (select 1 from ${users} where ${users.id} = ${ownerId} and ${users.isActive}
    and ${holdersOf(permission)}
    and (${users.scope} = 'company'
      or ${users.branchId} in (${sql.join([branchId, ...others], sql`, `)})
      or ${users.regionId} = (select ${branches.regionId} from ${branches}
        where ${branches.id} = ${branchId})))`;
