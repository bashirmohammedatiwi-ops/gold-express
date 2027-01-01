/** ما ينقص فرعاً قبل أن يعمل: يُقرأ من حاله الآن، فيختفي كل سطر وحده حين يكتمل */
import {
  BRANCH_NEEDS,
  type BranchNeed,
  type BranchNeeds,
  can,
  type Permission,
} from "@dahab/shared";
import { and, asc, eq, or, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  branches,
  branchRoutes,
  courierAreas,
  courierSetups,
  roles,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { worksInBranch } from "../../lib/covers.ts";
import { notFound } from "../../lib/errors.ts";
import { holdersOf } from "../../lib/roles.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { branchPay } from "../money/pay-levels.ts";

type BranchRow = typeof branches.$inferSelect;

export const branchNeeds = (db: Db, actor: Actor, id: number): Promise<BranchNeeds> =>
  db.asActor(actor, async (tx) => {
    const [branch] = await tx
      .select()
      .from(branches)
      .where(and(eq(branches.id, id), branchesInScope(actor)));
    if (!branch) throw notFound("الفرع");
    // نعم أو لا عن فرع يراه، ولو لم يكن له أن يرى موظفيه أو الأسعار
    return elevated(tx, async () => {
      const staff = await staffOf(tx, id);
      const { own, waiting, unpriced, uncovered } = await areasOf(tx, branch);
      const unpaid = await unpaidCouriers(tx, id);
      const isDone: Record<BranchNeed, boolean> = {
        ...staff,
        ...(await signsOf(tx, id)),
        routes: await hasBothWays(tx, id),
        areas: own + waiting > 0,
        prices: own + waiting > 0 && unpriced === 0,
        // من لم يُضف بعد لا يُقال عنه إنه اكتمل
        covered: own > 0 && uncovered === 0,
        commission: staff.courier && unpaid.length === 0,
        phone: branch.phone !== null,
        emergency: branch.emergencyPhone !== null,
      };
      const missing = (Object.keys(BRANCH_NEEDS) as BranchNeed[]).filter((need) => !isDone[need]);
      return {
        missing,
        areasAtOpening: branch.areasAtOpening,
        ...{ areas: own, unpriced, uncovered, unpaidCount: unpaid.length },
        // الأسماء لمن يحدد الأجر أو يرى الموظفين، والعدد يكفي غيرهم
        unpaid: can(actor, "cash.approve") || can(actor, "users.read") ? unpaid : [],
        doers: await doersOf(tx, actor, branch, missing),
      };
    });
  });

/** من فرعه هذا، ومن يغطيه الآن */
async function staffOf(tx: Tx, id: number) {
  const has = (permission: Permission): SQL<boolean> =>
    sql`coalesce(bool_or(${worksInBranch(id, permission)}), false)`;
  return onlyRow(
    await tx
      .select({
        manager: has("users.write"),
        store: has("shipments.store"),
        cashier: has("cash.receive"),
        courier: has("shipments.carry"),
      })
      .from(users)
      .where(
        and(
          users.isActive,
          or(
            eq(users.branchId, id),
            sql`${users.id} in (select user_id from branch_covers where branch_id = ${id})`,
          ),
        ),
      ),
  );
}

async function areasOf(tx: Tx, { id, areasAtOpening }: BranchRow) {
  const waiting = sql.param(areasAtOpening);
  const knownBySomeone = sql`exists (select 1 from ${courierAreas}
    join ${users} on ${users.id} = ${courierAreas.courierId}
    where ${courierAreas.areaId} = a.id and ${users.branchId} = ${id} and ${users.isActive}
      and ${holdersOf("shipments.carry")})`;
  const { rows } = await tx.execute<
    Record<"own" | "waiting" | "unpriced" | "uncovered", number>
  >(sql`
    select count(*) filter (where a.branch_id = ${id})::int as own,
      count(*) filter (where a.branch_id <> ${id})::int as waiting,
      count(*) filter (where p.fee is null)::int as unpriced,
      count(*) filter (where a.branch_id = ${id} and not ${knownBySomeone})::int as uncovered
    from ${areas} a
    left join lateral price_for(null, null, null, null, a.id, now()) p on true
    where a.is_active and (a.branch_id = ${id} or a.id = any (${waiting}::int[]))`);
  return onlyRow(rows);
}

/** ما حدث مرة يكفي: عدّ صندوق لم يُلغَ، أو فرع نُقلت أرصدته بعدّها، وتاجر يعمل */
async function signsOf(tx: Tx, id: number) {
  const { rows } = await tx.execute<{ box: boolean; merchants: boolean }>(sql`select
    exists (select 1 from box_checks
      where branch_id = ${id} and closed_at is not null and undone_at is null)
      or exists (select 1 from openings where branch_id = ${id} and status = 'approved') as box,
    exists (select 1 from merchants where branch_id = ${id} and is_active) as merchants`);
  return onlyRow(rows);
}

async function hasBothWays(tx: Tx, id: number): Promise<boolean> {
  const ways = await tx
    .select({ from: branchRoutes.fromBranchId })
    .from(branchRoutes)
    .where(
      and(
        branchRoutes.isActive,
        or(eq(branchRoutes.fromBranchId, id), eq(branchRoutes.toBranchId, id)),
      ),
    );
  return ways.some(({ from }) => from === id) && ways.some(({ from }) => from !== id);
}

/** من يعمل تحت مندوب رئيسي يأخذ أجره منه، فلا يُسأل عنه */
async function unpaidCouriers(tx: Tx, id: number) {
  const { levels, pickup } = await branchPay(tx, id);
  const pays = ({ commission, rates = [] }: (typeof levels)[number]) =>
    (commission ?? 0) > 0 || rates.some(({ fee }) => fee > 0);
  // أول مستوى حدد العمولة يغلب ما بعده، ولو حددها صفراً
  const first = levels.findIndex(({ commission }) => typeof commission === "number");
  const branchPays = levels.slice(0, first + 1).some(pays);
  const couriers = await tx
    .select({ id: users.id, name: users.fullName, setup: courierSetups })
    .from(users)
    .leftJoin(courierSetups, eq(courierSetups.courierId, users.id))
    .where(and(eq(users.branchId, id), users.isActive, holdersOf("shipments.carry")))
    .orderBy(asc(users.createdAt), asc(users.id));
  return couriers
    .filter(({ setup }) => {
      if (setup?.mainCourierId || (setup?.salary ?? 0) > 0) return false;
      if ((setup?.pickupPay ?? pickup) > 0) return false;
      return !(setup && pays(setup)) && !(typeof setup?.commission !== "number" && branchPays);
    })
    .map(({ id, name }) => ({ id, name }));
}

/** «ليس من عملي» لا يكفي: من يُسأل عنه؟ أدوار من يعمل الآن وله هذا الفرع وهذه الصلاحية */
async function doersOf(
  tx: Tx,
  actor: Actor,
  { id, regionId }: BranchRow,
  missing: readonly BranchNeed[],
): Promise<BranchNeeds["doers"]> {
  // الصندوق يعدّه من يعمل في الفرع. محاسب الإدارة يعدّ صندوقه هو
  const isHere = (need: BranchNeed) => need !== "box" || actor.branchId === id;
  const others = missing.filter(
    (need) => !can(actor, BRANCH_NEEDS[need].permission) || !isHere(need),
  );
  if (others.length === 0) return {};
  const working = await tx
    .selectDistinct({
      label: roles.label,
      permissions: roles.permissions,
      inBranch: sql<boolean>`${users.branchId} is not distinct from ${id}`,
    })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(
      and(
        users.isActive,
        or(
          eq(users.scope, "company"),
          eq(users.branchId, id),
          regionId === null ? undefined : eq(users.regionId, regionId),
        ),
      ),
    )
    .orderBy(asc(roles.label));
  return Object.fromEntries(
    others.map((need) => [
      need,
      working
        .filter(({ permissions }) => permissions.includes(BRANCH_NEEDS[need].permission))
        .filter(({ inBranch }) => need !== "box" || inBranch)
        .map(({ label }) => label),
    ]),
  );
}
