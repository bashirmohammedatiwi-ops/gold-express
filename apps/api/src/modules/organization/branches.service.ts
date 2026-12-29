/** الفروع */
import {
  BRANCH_STAGE_LABELS,
  BRANCH_STAGES,
  type Branch,
  type BranchName,
  type BranchStage,
  type branchCreateBody,
  type branchUpdateBody,
  GOVERNORATES,
  usesOldSystem,
} from "@dahab/shared";
import { and, asc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches, openings, regions, shipments, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { startOwnership } from "../../lib/parties.ts";
import { holdersOf } from "../../lib/roles.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { assertNothingLeft } from "./branch-closing.ts";

type BranchRow = typeof branches.$inferSelect;

/** القفل يمنع إيقاف الإقليم بينما يُضاف إليه فرع */
async function assertRegionOpen(tx: Tx, id: number | null): Promise<void> {
  if (id === null) return;
  const [row] = await tx.select().from(regions).where(eq(regions.id, id)).for("share");
  if (!row?.isActive) throw invalidField("regionId", "الإقليم غير موجود أو متوقف");
}

/**
 * الفرع الذي بدأ لا يرجع: شحناته ونقده هنا. ومن يعمل بالقديم لا يتركه إلا بدفعة نقل يوافق عليها
 * شخص ثانٍ، ولو كانت كلها أصفاراً: بها يُثبت أن القديم انتهى. وقبل أول شحنة تُصحح حالته كما يلزم.
 */
async function assertStageMoves(tx: Tx, { id, stage }: BranchRow, next = stage): Promise<void> {
  if (next === stage) return;
  await assertNotMoving(tx, id);
  const isForward = BRANCH_STAGES.indexOf(next) > BRANCH_STAGES.indexOf(stage);
  if (isForward && !(usesOldSystem(stage) && !usesOldSystem(next))) return;
  const [used] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(or(eq(shipments.originBranchId, id), eq(shipments.destinationBranchId, id)))
    .limit(1);
  if (!used) return;
  throw invalidField(
    "stage",
    isForward
      ? "يترك هذا الفرع القديم بدفعة نقل توافق عليها الإدارة، ولو لم يبقَ فيه شيء"
      : `بدأ العمل في هذا الفرع، فلا يعود إلى «${BRANCH_STAGE_LABELS[next as BranchStage]}»`,
  );
}

/** دفعة بدأت تُنقل بها أرصدته، وهي تغيّر حالته عند الموافقة، فلا تتغير تحتها */
async function assertNotMoving(tx: Tx, branchId: number): Promise<void> {
  const live = and(eq(openings.branchId, branchId), inArray(openings.status, ["draft", "signed"]));
  if ((await tx.$count(openings, live)) === 0) return;
  throw invalidField("stage", "له دفعة نقل لم تنتهِ. أكملها أو احذفها أولاً");
}

async function regionName(tx: Tx, id: number | null): Promise<string | null> {
  if (id === null) return null;
  const [row] = await tx.select({ name: regions.name }).from(regions).where(eq(regions.id, id));
  if (!row) throw invalidField("regionId", "الإقليم غير موجود");
  return row.name;
}

const describeBranch = (b: BranchRow, region: string | null) => ({
  code: b.code,
  name: b.name,
  governorate: GOVERNORATES[b.governorate],
  region,
  phone: b.phone,
  emergencyPhone: b.emergencyPhone,
  address: b.address,
  isActive: b.isActive,
  stage: BRANCH_STAGE_LABELS[b.stage],
  pausedReason: b.pausedReason,
});

/** الفروع مع مديرها وعدد موظفيها */
export function selectBranches(tx: Tx, where: SQL | undefined): Promise<Branch[]> {
  return tx
    .select({
      id: branches.id,
      code: branches.code,
      name: branches.name,
      governorate: branches.governorate,
      regionId: branches.regionId,
      regionName: regions.name,
      phone: branches.phone,
      emergencyPhone: branches.emergencyPhone,
      address: branches.address,
      isActive: branches.isActive,
      stage: branches.stage,
      pausedReason: branches.pausedReason,
      managerName: sql<string | null>`(select ${users.fullName} from ${users}
        where ${users.branchId} = ${branches.id} and ${holdersOf("users.write")}
          and ${users.isActive} order by ${users.createdAt} limit 1)`,
      staffCount: sql<number>`(select count(*)::int from ${users}
        where ${users.branchId} = ${branches.id} and ${users.isActive})`,
    })
    .from(branches)
    .leftJoin(regions, eq(regions.id, branches.regionId))
    .where(where)
    .orderBy(asc(branches.name));
}

/** اسم فرع يختاره المستخدم في نموذج */
export async function branchName(tx: Tx, id: number, field = "branchId"): Promise<string> {
  const [row] = await tx.select().from(branches).where(eq(branches.id, id));
  if (!row) throw invalidField(field, "الفرع غير موجود");
  return row.name;
}

export class BranchesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  names(actor: Actor): Promise<BranchName[]> {
    return this.#db.asActor(actor, async (tx) => {
      const { rows } = await tx.execute<{ id: number; name: string }>(
        sql`select id, name from branch_directory where is_active order by name`,
      );
      return rows;
    });
  }

  list(actor: Actor): Promise<Branch[]> {
    return this.#db.asActor(actor, (tx) => selectBranches(tx, branchesInScope(actor)));
  }

  create(
    actor: Actor,
    input: z.output<typeof branchCreateBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      await assertRegionOpen(tx, input.regionId);
      const region = await regionName(tx, input.regionId);
      const row = onlyRow(await tx.insert(branches).values(input).returning());
      await startOwnership(tx, row.id);
      await writeAudit(tx, meta, {
        actor,
        action: "branch.created",
        entity: { id: row.id, label: row.name },
        branchId: row.id,
        after: describeBranch(row, region),
      });
      return { id: row.id };
    });
  }

  update(
    actor: Actor,
    id: number,
    input: z.output<typeof branchUpdateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx.select().from(branches).where(eq(branches.id, id)).for("update");
      if (!before) throw notFound("الفرع");
      const { closeReason: reason, ...fields } = input;
      if (Object.keys(fields).length === 0) return;
      const closes = fields.isActive === false && before.isActive;
      if (closes) {
        if (!reason) throw invalidField("closeReason", "اكتب لماذا يُغلق");
        await assertNothingLeft(tx, id);
      }
      await assertStageMoves(tx, before, input.stage);
      const reopened = input.isActive === true && !before.isActive;
      const moved = input.regionId !== undefined && input.regionId !== before.regionId;
      if (reopened || moved) {
        await assertRegionOpen(tx, input.regionId === undefined ? before.regionId : input.regionId);
      }
      const [after] = await tx.update(branches).set(fields).where(eq(branches.id, id)).returning();
      if (!after) throw notFound("الفرع");
      const diff = changes(
        describeBranch(before, await regionName(tx, before.regionId)),
        describeBranch(after, await regionName(tx, after.regionId)),
      );
      if (!diff) return;
      await writeAudit(tx, meta, {
        actor,
        action: closes ? "branch.closed" : reopened ? "branch.reopened" : "branch.updated",
        entity: { id, label: after.name },
        branchId: id,
        before: diff.before,
        after: { ...diff.after, ...(closes && { reason }) },
      });
    });
  }
}
