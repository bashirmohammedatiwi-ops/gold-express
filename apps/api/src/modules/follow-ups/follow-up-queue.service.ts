/** المهمة التالية لمن يعمل في المتابعة، والقائمة كلها */
import {
  type CallParty,
  type CallResult,
  type FollowUp,
  type FollowUpTask,
  type followUpListQuery,
  holdMinutes,
  type NextFollowUp,
  postponeUntil,
  visitsProven,
} from "@dahab/shared";
import { and, asc, eq, gte, isNotNull, isNull, lt, lte, min, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  branches,
  followUpCalls,
  followUps,
  merchants,
  shipmentEvents,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchesInScope, branchNameOf, inBranches } from "../../lib/scope.ts";
import { TODAY } from "../../lib/today.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { heldBy, NOT_HELD, taskChanged } from "./follow-up-file.ts";

/** الفرع الصريح غير المتاح ليس قائمة أعمال فارغة. نبقي شرط النطاق أيضاً في كل قراءة. */
export async function checkFollowUpBranch(tx: Tx, actor: Actor, branchId?: number) {
  if (branchId === undefined) return;
  if (!(await tx.$count(branches, and(eq(branches.id, branchId), branchesInScope(actor))))) {
    throw notFound("الفرع");
  }
}

const IS_FREE = or(isNull(followUps.heldUntil), lt(followUps.heldUntil, sql`now()`));
export const IS_WAITING = and(
  isNull(followUps.closedAt),
  lte(followUps.nextAt, sql`now()`),
  IS_FREE,
);
/** تجاوزت موعدها بأكثر من نصف ساعة ولا أحد يتولاها الآن، في اللوحة والقائمة والتصدير. */
export const IS_OVERDUE = and(IS_WAITING, lt(followUps.nextAt, sql`now() - interval '30 minutes'`));
const TIMING = { waiting: IS_WAITING, overdue: IS_OVERDUE };

/** يمنع طلبين من تبويبين للموظف نفسه من حجز مهمتين مختلفتين. */
const lockWorker = (tx: Tx, actor: Actor) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`follow-up:${actor.id}`}, 0))`);

export class FollowUpQueue {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** ما بيده الآن، بلا أن يأخذ غيره */
  mine(actor: Actor): Promise<NextFollowUp> {
    return this.#db.asActor(actor, (tx) => view(tx, actor));
  }

  /** يأخذ الأهم ثم الأقدم. موظفان يطلبان معاً يأخذ كل منهما مهمة غير الآخر */
  next(actor: Actor, meta: RequestMeta): Promise<NextFollowUp> {
    return this.#db.asActor(actor, async (tx) => {
      await lockWorker(tx, actor);
      const [held] = await tx.select({ id: followUps.id }).from(followUps).where(heldBy(actor));
      if (!held) await take(tx, actor, meta);
      return view(tx, actor);
    });
  }

  /** يعيدها إلى القائمة بلا نتيجة */
  release(
    actor: Actor,
    expectedTaskId?: number,
    expectedHeldUntil?: string,
    includeState = false,
  ): Promise<NextFollowUp | undefined> {
    return this.#db.asActor(actor, async (tx) => {
      await lockWorker(tx, actor);
      const released = await tx
        .update(followUps)
        .set(NOT_HELD)
        .where(
          and(
            heldBy(actor, expectedHeldUntil),
            expectedTaskId === undefined ? undefined : eq(followUps.id, expectedTaskId),
          ),
        )
        .returning({ id: followUps.id });
      if ((expectedTaskId !== undefined || expectedHeldUntil !== undefined) && !released.length)
        throw taskChanged();
      return includeState ? view(tx, actor) : undefined;
    });
  }

  list(actor: Actor, query: z.output<typeof followUpListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      await checkFollowUpBranch(tx, actor, query.branchId);
      const rows = await tx
        .select({ ...COLUMNS, rank: followUps.rank, isHeld: sql<boolean>`not ${IS_FREE}` })
        .from(followUps)
        .innerJoin(shipments, eq(shipments.id, followUps.shipmentId))
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(
          and(
            query.timing ? TIMING[query.timing] : isNull(followUps.closedAt),
            inBranches(actor, followUps.branchId),
            query.branchId ? eq(followUps.branchId, query.branchId) : undefined,
            query.kind ? eq(followUps.kind, query.kind) : undefined,
            query.cursor ? afterCursor(query.cursor) : undefined,
          ),
        )
        .orderBy(asc(followUps.rank), asc(followUps.nextAt), asc(followUps.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => `${row.rank}_${row.nextAt.toISOString()}_${row.id}`, size);
      return {
        ...page,
        items: page.items.map(
          ({ rank: _, isHeld, ...row }): FollowUp => ({
            ...toTask(row),
            holderName: isHeld ? row.holderName : null,
          }),
        ),
      };
    });
  }
}

/** أعمدة المهمة وشحنتها. رقم الزبون ليس منها */
const COLUMNS = {
  id: followUps.id,
  kind: followUps.kind,
  number: shipments.number,
  branchName: branchNameOf(followUps.branchId),
  merchantName: shipments.merchantName,
  recipientName: shipments.recipientName,
  areaName: areas.name,
  party: followUps.party,
  unanswered: followUps.unanswered,
  nextAt: followUps.nextAt,
  openedAt: followUps.openedAt,
  note: followUps.note,
  holderName: followUps.holderName,
  status: shipments.status,
  courierName: shipments.courierName,
  attempts: shipments.attempts,
  failureReason: shipments.failureReason,
  reasonText: shipments.reasonText,
  failedAt: shipments.attemptFailedAt,
};
type TaskColumns = { [K in keyof typeof COLUMNS]: unknown } & {
  nextAt: Date;
  openedAt: Date;
  failedAt: Date | null;
};
const toTask = <Row extends TaskColumns>({ nextAt, openedAt, failedAt, ...row }: Row) => ({
  ...row,
  nextAt: nextAt.toISOString(),
  openedAt: openedAt.toISOString(),
  failedAt: failedAt?.toISOString() ?? null,
});

function afterCursor(cursor: string): SQL | undefined {
  const [rank, at, id] = cursor.split("_");
  if (!Number(rank) || !Number(id) || Number.isNaN(Date.parse(at ?? ""))) return undefined;
  return sql`(${followUps.rank}, date_trunc('milliseconds', ${followUps.nextAt}), ${followUps.id})
    > (${Number(rank)}, ${at}::timestamptz, ${Number(id)})`;
}

async function take(tx: Tx, actor: Actor, meta: RequestMeta): Promise<void> {
  const [found] = await tx
    .select({ id: followUps.id, kind: followUps.kind, shipmentId: followUps.shipmentId })
    .from(followUps)
    .where(and(IS_WAITING, inBranches(actor, followUps.branchId)))
    .orderBy(asc(followUps.rank), asc(followUps.nextAt), asc(followUps.id))
    .limit(1)
    .for("update", { skipLocked: true });
  if (!found) return;
  await tx
    .update(followUps)
    .set({
      holderId: actor.id,
      holderName: actor.fullName,
      heldUntil: new Date(Date.now() + holdMinutes(found.kind) * 60_000),
    })
    .where(eq(followUps.id, found.id));
  const { number, branchId } = onlyRow(
    await tx
      .select({ number: shipments.number, branchId: shipments.currentBranchId })
      .from(shipments)
      .where(eq(shipments.id, found.shipmentId)),
  );
  await writeAudit(tx, meta, {
    actor,
    action: "shipment.phone_revealed",
    entity: { id: number, label: number },
    branchId: actor.branchId ?? branchId,
  });
}

async function view(tx: Tx, actor: Actor): Promise<NextFollowUp> {
  const here = inBranches(actor, followUps.branchId);
  const later = and(isNull(followUps.closedAt), sql`${followUps.nextAt} > now()`, here);
  const { count, nextAt } = onlyRow(
    await tx
      .select({ count: sql<number>`count(*)::int`, nextAt: min(followUps.nextAt) })
      .from(followUps)
      .where(later),
  );
  const isMineToday = and(eq(followUps.closedBy, actor.id), gte(followUps.closedAt, TODAY));
  return {
    task: await heldTask(tx, actor),
    doneToday: await tx.$count(followUps, and(isMineToday, here)),
    waiting: await tx.$count(followUps, and(IS_WAITING, here)),
    later: count,
    nextAt: nextAt?.toISOString() ?? null,
  };
}

async function heldTask(tx: Tx, actor: Actor): Promise<FollowUpTask | null> {
  const [found] = await tx
    .select({ task: COLUMNS, row: shipments, heldUntil: followUps.heldUntil })
    .from(followUps)
    .innerJoin(shipments, eq(shipments.id, followUps.shipmentId))
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(heldBy(actor))
    .limit(1);
  if (!found?.heldUntil) return null;
  const { task, row, heldUntil } = found;
  const place = await workplaceOf(tx, row.currentBranchId);
  const { holderName: _, ...rest } = toTask(task);
  return {
    ...rest,
    heldUntil: heldUntil.toISOString(),
    phones: task.party === "customer" ? customerPhones(row) : [await merchantPhone(tx, row)],
    codAmount: row.codAmount,
    address: row.address,
    calls: await callsOf(tx, row),
    dateFrom: place.today,
    dateUntil: postponeUntil(row, place),
    canConfirmReturn: visitsProven(row, place.rules),
  };
}

/** اتصالاتنا، وما أجاب به نظام التاجر بينها. جوابه في خط الشحنة وحده، فلا يُعدّ من عمل موظفينا */
async function callsOf(tx: Tx, { id, createdAt }: Shipment): Promise<FollowUpTask["calls"]> {
  const ours = await tx.select().from(followUpCalls).where(eq(followUpCalls.shipmentId, id));
  const theirs = await tx
    .select()
    .from(shipmentEvents)
    .where(
      and(
        eq(shipmentEvents.shipmentId, id),
        // يحصر القراءة في أقسام ما بعد إنشائها
        gte(shipmentEvents.at, createdAt),
        eq(shipmentEvents.type, "call"),
        isNotNull(shipmentEvents.memberId),
      ),
    );
  const all = [
    ...ours.map((call) => ({ ...call, isMerchants: false })),
    ...theirs.map(({ at, note, actorName, details }) => ({
      ...{ at, note, actorName: actorName ?? "", isMerchants: true },
      ...{ date: null, ...(details as { party: CallParty; result: CallResult; date?: string }) },
    })),
  ];
  return all
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ at, party, result, date, note, actorName, isMerchants }) => ({
      ...{ at: at.toISOString(), party, result, date, note, actorName, isMerchants },
    }));
}

type Shipment = typeof shipments.$inferSelect;
type Phones = Pick<typeof shipments.$inferSelect, "recipientPhone" | "recipientPhone2">;
const customerPhones = ({ recipientPhone, recipientPhone2 }: Phones): string[] =>
  recipientPhone2 ? [recipientPhone, recipientPhone2] : [recipientPhone];

/** التاجر قد يكون في فرع آخر لا يراه الموظف. يرى رقمه وحده، ما دامت المهمة معه */
async function merchantPhone(tx: Tx, { merchantId }: { merchantId: number }): Promise<string> {
  const rows = await elevated(tx, () =>
    tx.select({ phone: merchants.phone }).from(merchants).where(eq(merchants.id, merchantId)),
  );
  return onlyRow(rows).phone;
}
