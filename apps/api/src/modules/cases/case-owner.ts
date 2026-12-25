/** صاحب القضية ومهلتها: من يملك صلاحيتها في مكانها وعنده أقل القضايا. إذا لم يوجد تنتقل إلى من فوقه */
import {
  type Allowance,
  type CaseKind,
  DESKS,
  deadline,
  firstLevel,
  halved,
  type Permission,
  problemOf,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, asc, eq, isNull, notInArray, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { branches, cases, roles, users } from "../../db/schema/index.ts";
import { holdersOf } from "../../lib/roles.ts";
import { workplaceOf } from "../../lib/workplace.ts";

export interface Post {
  level: number;
  ownerId: string | null;
  ownerName: string | null;
}

interface Wanted {
  kind: CaseKind;
  /** null لما يحدث في الإدارة العامة */
  branchId: number | null;
  level: number;
  /** من تخصه القضية، أو من طلب القرار */
  except: readonly (string | null)[];
  /** غير صلاحية نوعها، كالموافقة على تعويض */
  permission?: Permission;
}

/** الدرجة التي تبدأ منها. ما لا فرع له يبدأ من الإدارة */
export const startLevel = (kind: CaseKind, branchId: number | null): number =>
  branchId === null || problemOf(kind).isPrivate ? TOP_LEVEL : firstLevel(problemOf(kind).desk);

/** يُنادى بصلاحية النظام: من فوق الفرع خارج نطاق من يفتحها */
export async function postFor(tx: Tx, wanted: Wanted): Promise<Post> {
  for (let level = wanted.level; level <= TOP_LEVEL; level++) {
    const owner = await ownerAt(tx, { ...wanted, level });
    if (owner) return { level, ownerId: owner.id, ownerName: owner.fullName };
  }
  return { level: TOP_LEVEL, ownerId: null, ownerName: null };
}

async function ownerAt(tx: Tx, { kind, branchId, level, except, permission }: Wanted) {
  const place = placeOf(level, branchId);
  if (!place) return undefined;
  const needed =
    permission ?? (level === 0 ? DESKS[problemOf(kind).desk].permission : "cases.decide");
  const excluded = except.filter((id) => id !== null);
  const load = sql`(select count(*) from ${cases}
    where ${cases.ownerId} = ${users.id} and ${cases.closedAt} is null)`;
  const [owner] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(
      and(
        users.isActive,
        place,
        holdersOf(needed),
        holdersOf("cases.work"),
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

export async function dueAt(
  tx: Tx,
  branchId: number | null,
  allowance: Allowance,
  from = new Date(),
): Promise<Date> {
  const { rules, calendar } = await workplaceOf(tx, branchId);
  return deadline(from, allowance, { calendar, hours: rules });
}

/** كل درجة فوق درجتها الأولى لها نصف مهلة ما قبلها */
export const allowanceAt = (kind: CaseKind, branchId: number | null, level: number): Allowance =>
  halved(problemOf(kind).allowance, Math.max(0, level - startLevel(kind, branchId)));

/** أُوقف صاحبها أو نُقل من مكانها أو فقد دوره */
export const OWNER_LEFT = and(
  isNull(cases.closedAt),
  sql`${cases.ownerId} is not null and not exists (
    select 1 from ${users} where ${users.id} = ${cases.ownerId} and ${users.isActive}
      and ${holdersOf("cases.work")}
      and (${users.scope} = 'company'
        or ${users.branchId} in (${cases.branchId}, ${cases.otherBranchId})
        or ${users.regionId} = (select ${branches.regionId} from ${branches}
          where ${branches.id} = ${cases.branchId})))`,
);
