/** التغطية كما تُعرض وتُنزَّل، ومن يستطيع إنهاءها */
import {
  type Cover,
  type CoverState,
  can,
  canGrant,
  SCOPE_LABELS,
  scopeContains,
} from "@dahab/shared";
import { aliasedTable, and, desc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { accounts, branchCovers, branches, regions, roles, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { COVER_DAY, COVER_IS_AHEAD, COVER_IS_LIVE } from "../../lib/covers.ts";
import { branchNameOf } from "../../lib/scope.ts";

const homeRole = aliasedTable(roles, "home_role");
const homeBranch = aliasedTable(branches, "home_branch");
const STATE = sql<CoverState>`case when ${COVER_IS_LIVE} then 'live'
  when ${COVER_IS_AHEAD} then 'coming' else 'past' end`;
export const inState = (state: CoverState | "ending"): SQL =>
  state === "ending"
    ? sql`${COVER_IS_LIVE} and ${branchCovers.endsOn} <= ${COVER_DAY} + 1`
    : sql`${STATE} = ${state}`;

export type CoverRecord = Awaited<ReturnType<typeof selectCovers>>[number];

export const selectCovers = (tx: Tx, where: SQL | undefined, limit: number) =>
  tx
    .select({
      cover: branchCovers,
      state: STATE,
      roleLabel: roles.label,
      branchName: branchNameOf(branchCovers.branchId),
      branchRegionId: branches.regionId,
      user: users,
      homeRole: homeRole.label,
      homeBranch: branchNameOf(users.branchId),
      homeRegionId: homeBranch.regionId,
      homeRegion: regions.name,
    })
    .from(branchCovers)
    .innerJoin(roles, eq(roles.key, branchCovers.role))
    .innerJoin(users, eq(users.id, branchCovers.userId))
    .innerJoin(homeRole, eq(homeRole.key, users.role))
    // فرع خارج نطاقه يظهر اسمه وحده
    .leftJoin(branches, eq(branches.id, branchCovers.branchId))
    .leftJoin(homeBranch, eq(homeBranch.id, users.branchId))
    .leftJoin(regions, eq(regions.id, users.regionId))
    .where(where)
    .orderBy(desc(branchCovers.id))
    .limit(limit);

/** ينهيها من يستطيع أن يعطي مثلها، ومن يدير صاحبها. ولا ينهي أحد تغطيته: يرجع إلى عمله وحده */
export function mayEnd(actor: Actor, { cover, user, ...row }: CoverRecord): boolean {
  if (!can(actor, "users.write") || user.id === actor.id) return false;
  const there = { scope: "branch", regionId: null, branchId: cover.branchId } as const;
  return (
    canGrant(actor, { ...there, role: cover.role, branchRegionId: row.branchRegionId }) ||
    canGrant(actor, { ...user, branchRegionId: row.homeRegionId })
  );
}

/** في صندوقه هناك نقد. يُسأل بصلاحية الدفتر، ولا يخرج منه إلا نعم أو لا */
async function withCash(tx: Tx, rows: CoverRecord[]): Promise<Set<string>> {
  if (rows.length === 0) return new Set();
  const boxes = await elevated(tx, () =>
    tx
      .select({ userId: accounts.userId, branchId: accounts.branchId })
      .from(accounts)
      .where(
        and(
          eq(accounts.kind, "cash_box"),
          ne(accounts.balance, 0),
          inArray(
            accounts.userId,
            rows.map(({ user }) => user.id),
          ),
        ),
      ),
  );
  return new Set(boxes.map(({ userId, branchId }) => `${userId} ${branchId}`));
}

export async function viewCovers(tx: Tx, actor: Actor, rows: CoverRecord[]): Promise<Cover[]> {
  const boxes = await withCash(tx, rows);
  return rows.map((row) => {
    const { cover, user, state } = row;
    return {
      id: cover.id,
      userId: user.id,
      userName: user.fullName,
      homeRole: row.homeRole,
      homePlace: row.homeBranch ?? row.homeRegion ?? SCOPE_LABELS[user.scope],
      role: cover.role,
      roleLabel: row.roleLabel,
      branchId: cover.branchId,
      branchName: row.branchName,
      startsOn: cover.startsOn,
      endsOn: cover.endsOn,
      reason: cover.reason,
      givenByName: cover.givenByName,
      givenAt: cover.createdAt.toISOString(),
      state,
      endedAt: cover.endedAt?.toISOString() ?? null,
      endedByName: cover.endedByName,
      endReason: cover.endReason,
      canViewUser:
        can(actor, "users.read") &&
        scopeContains(actor, { ...user, branchRegionId: row.homeRegionId }),
      branchInScope: scopeContains(actor, {
        scope: "branch",
        branchId: cover.branchId,
        branchRegionId: row.branchRegionId,
        regionId: null,
      }),
      canEnd: state !== "past" && mayEnd(actor, row),
      leavesCash: boxes.has(`${user.id} ${cover.branchId}`),
    };
  });
}
