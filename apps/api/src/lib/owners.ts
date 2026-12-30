/** من يستلم عملاً في فرع: من يملك صلاحيته وعنده أقل منه. إذا لم يوجد ينتقل إلى من فوقه */
import { type Permission, TOP_LEVEL } from "@dahab/shared";
import { and, asc, eq, notInArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client.ts";
import { branches, roles, users } from "../db/schema/index.ts";
import { worksInBranch } from "./covers.ts";
import { roleHas } from "./roles.ts";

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
  always?: readonly Permission[];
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
  const permission = permissionAt(level);
  const works = worksOn(level, branchId, [permission, ...(always ?? [])]);
  if (!works) return undefined;
  const excluded = except.filter((id) => id !== null);
  const [owner] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(
      and(users.isActive, works, excluded.length > 0 ? notInArray(users.id, excluded) : undefined),
    )
    // العمل اليومي لأصحابه، والمدير بعدهم
    .orderBy(sql`'cases.decide' = any (${roles.permissions})`, load, asc(users.id))
    .limit(1);
  return owner;
}

/** من يغطي الفرع الآن يستلم ما يستلمه صاحب العمل */
function worksOn(
  level: number,
  branchId: number | null,
  permissions: [Permission, ...Permission[]],
): SQL | undefined {
  const holds = roleHas(users.role, permissions);
  if (level === TOP_LEVEL) return and(eq(users.scope, "company"), holds);
  if (branchId === null) return undefined;
  if (level < TOP_LEVEL - 1) return worksInBranch(branchId, ...permissions);
  return and(
    holds,
    eq(users.scope, "region"),
    sql`${users.regionId} = (select ${branches.regionId} from ${branches}
      where ${branches.id} = ${branchId})`,
  );
}

/** يعمل في هذا المكان أو فوقه، وما زال يملك الصلاحية */
export function worksAt(
  ownerId: PgColumn,
  required: Permission | readonly [Permission, ...Permission[]],
  places: [PgColumn, ...PgColumn[]],
  isPrivate?: PgColumn,
): SQL {
  const permissions: [Permission, ...Permission[]] =
    typeof required === "string" ? [required] : [...required];
  const holds = roleHas(users.role, permissions);
  // كل فرع طرف في الملف، وتُفحص صلاحيات التغطية مجتمعةً في دورها وحده.
  const local = sql`((
      ${users.scope} = 'region' and ${holds} and ${users.regionId} in (
        select ${branches.regionId} from ${branches} where ${branches.id} in (${sql.join(places, sql`, `)})
      ))
    or ${sql.join(
      places.map((branch) => worksInBranch(branch, ...permissions)),
      sql` or `,
    )})`;
  return sql`exists (select 1 from ${users} where ${users.id} = ${ownerId} and ${users.isActive}
    and ((${users.scope} = 'company' and ${holds})
      or ${isPrivate ? sql`(not ${isPrivate} and ${local})` : local}))`;
}
