/** التغطية المؤقتة في الاستعلامات: من يعمل في الفرع الآن، ولو كان فرعه غيره */
import type { Permission } from "@dahab/shared";
import { and, eq, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client.ts";
import { branchCovers, roleScopes, roles, users } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { roleHas } from "./roles.ts";
import { inBranches, usersInScope } from "./scope.ts";

/** اليوم في بغداد. به تبدأ التغطية وبه تنتهي، بلا مهمة تنهيها */
export const COVER_DAY = sql`(now() at time zone 'Asia/Baghdad')::date`;

const stillStands = sql`(${branchCovers.endedAt} is null and exists (
  select from ${roleScopes} where ${roleScopes.role} = ${branchCovers.role}
    and ${roleScopes.scope} = 'branch'))`;
/** تعمل الآن: بدأت، ولم يمر آخر يومها، ولم تُنهَ، وما زال دورها يصح في فرع */
export const COVER_IS_LIVE = sql<boolean>`(${stillStands}
  and ${COVER_DAY} between ${branchCovers.startsOn} and ${branchCovers.endsOn})`;
/** تعمل الآن أو تبدأ لاحقاً */
export const COVER_IS_AHEAD = sql<boolean>`(${stillStands} and ${COVER_DAY} <= ${branchCovers.endsOn})`;

/** يغطي الآن ما يصح عليه هذا الشرط. لاستعلام فيه جدول المستخدمين */
const coversNow = (...conditions: (SQL | undefined)[]): SQL =>
  sql`exists (select from ${branchCovers}
    where ${and(eq(branchCovers.userId, users.id), COVER_IS_LIVE, ...conditions)})`;

/** يعمل في هذا الفرع بهذه الصلاحيات: هو فرعه، أو يغطيه الآن */
export const worksInBranch = (
  branchId: PgColumn | number,
  ...permissions: [Permission, ...Permission[]]
): SQL =>
  sql`(${and(eq(users.branchId, branchId), roleHas(users.role, permissions))}
    or ${coversNow(eq(branchCovers.branchId, branchId), roleHas(branchCovers.role, permissions))})`;

/** زملاؤه الآن: من في نطاقه، ومن يغطي فرعاً فيه */
export const colleaguesInScope = (actor: Actor): SQL | undefined =>
  actor.scope === "company"
    ? undefined
    : or(usersInScope(actor), coversNow(inBranches(actor, branchCovers.branchId)));

/** ما يعدّه أو يشهد عليه صاحبه في عمل غير الذي أمامه: عمله الأصلي، أو تغطية الآن أو لاحقاً */
export const COUNTS_ELSEWHERE = sql<Permission[]>`array(
  select wanted from unnest(array['cash.receive', 'couriers.witness']) wanted
  where exists (select from ${roles} own where own.key = ${users.role}
      and wanted = any (own.permissions))
    or exists (select from ${branchCovers} join ${roles} covering on covering.key = ${branchCovers.role}
      where ${branchCovers.userId} = ${users.id} and ${COVER_IS_AHEAD}
        and wanted = any (covering.permissions)))`;

/** تغطيته ما زالت تعمل. يُسأل بعد قفل صاحبها، فلا تُنهى بين السؤال وما بعده */
export async function isCoverLive(tx: Tx, coverId: number): Promise<boolean> {
  const [live] = await tx
    .select({ id: branchCovers.id })
    .from(branchCovers)
    .where(and(eq(branchCovers.id, coverId), COVER_IS_LIVE));
  return live !== undefined;
}

/** له تغطية الآن أو لاحقاً. لاستعلام فيه جدول المستخدمين */
export const HAS_COVERS = sql<boolean>`exists (select from ${branchCovers}
  where ${branchCovers.userId} = ${users.id} and ${COVER_IS_AHEAD})`;
