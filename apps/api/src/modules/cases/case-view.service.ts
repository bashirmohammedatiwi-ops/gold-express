/** القضايا في قائمة واحدة، وملف كل منها، وأعدادها */
import {
  CASE_VIEW_CODES,
  type Case,
  type CaseCounts,
  type CaseDetail,
  type CaseView,
  can,
  type caseListQuery,
  INITIAL_WORK_RULES,
  type WorkRules,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import {
  caseEvents,
  cases,
  charges,
  compensations,
  merchants,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { CASH_NOT_COUNTED, countsCash, visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { chargesWhere } from "../charges/charge-view.ts";
import { chargeableOf } from "../charges/chargeable.ts";
import { claimsOf } from "../compensations/claims.ts";
import { compensationsWhere, seesCompensations } from "../compensations/compensation-view.ts";
import type { CaseRow } from "./case-file.ts";
import { casesInScope, lateCashLeft, mayPropose, stepsFor } from "./case-rules.ts";
import { decisionsFor } from "./cash-decisions.ts";

type Query = z.output<typeof caseListQuery>;
type Rules = Map<number | null, WorkRules>;

const IS_LATE = and(
  isNull(cases.closedAt),
  sql`${cases.stage} <> 'waiting'`,
  sql`${cases.dueAt} < now()`,
);

/** مع كل عرض للمفتوح، حتى يُقرأ من فهرسه ولا تُمسح قضايا السنين كلها */
const STILL_OPEN = isNull(cases.closedAt);

const viewOf = (actor: Actor, view: CaseView): SQL | undefined => {
  switch (view) {
    case "mine":
      return and(
        STILL_OPEN,
        // لم يبق من يحق له القرار: تظهر للإدارة كلها لتحوّلها أو تضيف من يقرر
        actor.scope === "company" && can(actor, "cases.decide")
          ? or(eq(cases.ownerId, actor.id), isNull(cases.ownerId))
          : eq(cases.ownerId, actor.id),
        sql`${cases.stage} <> 'waiting'`,
        // وافق على تعويضها، والدور الآن للتاجر
        sql`not exists (select 1 from ${compensations}
          where ${compensations.caseId} = ${cases.id} and ${compensations.status} = 'approved')`,
      );
    case "working":
      return and(STILL_OPEN, sql`${cases.stage} in ('open', 'investigating')`);
    case "waiting":
      return and(STILL_OPEN, eq(cases.stage, "waiting"));
    case "deciding":
      return and(STILL_OPEN, sql`${cases.stage} in ('deciding', 'decided')`);
    case "closed":
      return isNotNull(cases.closedAt);
  }
};

/** أين تكررت المشكلة نفسها في هذه المدة */
const REPEAT_DAYS = 30;
const REPEAT_FROM = 3;
const MOST_REPEATED = 10;

export class CaseViewService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: Query, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const isClosed = query.view === "closed" || query.open === false;
      const rows = await rowsWhere(tx, actor, and(casesInScope(actor), filtersOf(actor, query)), {
        // المفتوحة أقربها موعداً أولاً، والمغلقة أحدثها
        order: isClosed ? [desc(cases.id)] : [asc(cases.dueAt), asc(cases.id)],
        after: query.cursor ? afterCursor(query.cursor, isClosed) : undefined,
        limit: size + 1,
      });
      const page = pageOf(
        rows,
        ({ row }) => (isClosed ? String(row.id) : `${row.dueAt.toISOString()}_${row.id}`),
        size,
      );
      const rules = await rulesOf(tx, page.items);
      return { ...page, items: page.items.map((found) => caseOf(actor, found, rules)) };
    });
  }

  get(actor: Actor, id: number): Promise<CaseDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const [found] = await rowsWhere(tx, actor, and(casesInScope(actor), eq(cases.id, id)), {
        limit: 1,
      });
      if (!found) throw notFound("القضية");
      const { row } = found;
      const claims = await claimsOf(tx, id);
      return {
        ...caseOf(actor, found, await rulesOf(tx, [found])),
        shipment: await shipmentOf(tx, actor, row.shipmentId),
        events: await eventsOf(tx, id),
        compensations: seesCompensations(actor)
          ? await compensationsWhere(tx, actor, eq(compensations.caseId, id))
          : [],
        steps: stepsFor(actor, row, claims),
        canPropose: mayPropose(actor, row, claims),
        charge: (await chargesWhere(tx, actor, eq(charges.caseId, id), 1))[0] ?? null,
        chargeable: await chargeable(tx, actor, row),
        lateCash: lateCashLeft(actor, row),
      };
    });
  }

  counts(actor: Actor, branchId: number | undefined): Promise<CaseCounts> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(casesInScope(actor), branchId ? eq(cases.branchId, branchId) : undefined);
      const count = (condition: SQL | undefined) =>
        sql<number>`count(*) filter (where ${condition})::int`;
      const [open] = await tx
        .select({
          mine: count(viewOf(actor, "mine")),
          working: count(viewOf(actor, "working")),
          waiting: count(viewOf(actor, "waiting")),
          deciding: count(viewOf(actor, "deciding")),
          late: count(IS_LATE),
        })
        .from(cases)
        .where(and(here, isNull(cases.closedAt)));
      const since = new Date(Date.now() - REPEAT_DAYS * 86_400_000);
      const closed = await tx.$count(cases, and(here, gte(cases.closedAt, since)));
      const many = sql<number>`count(*)::int`;
      const repeated = await tx
        .select({
          branchId: sql<number>`${cases.branchId}`,
          branchName: sql<string>`${branchNameOf(cases.branchId)}`,
          kind: cases.kind,
          count: many,
        })
        .from(cases)
        .where(and(here, isNotNull(cases.branchId), gte(cases.openedAt, since)))
        .groupBy(cases.branchId, cases.kind)
        .having(sql`${many} >= ${REPEAT_FROM}`)
        .orderBy(desc(many))
        .limit(MOST_REPEATED);
      const { late = 0, ...views } = open ?? {};
      return {
        views: Object.fromEntries(
          CASE_VIEW_CODES.map((view) => [
            view,
            view === "closed" ? closed : (views[view as keyof typeof views] ?? 0),
          ]),
        ) as CaseCounts["views"],
        late,
        repeated,
      };
    });
  }
}

async function chargeable(tx: Tx, actor: Actor, row: CaseRow): Promise<CaseDetail["chargeable"]> {
  const possible = await chargeableOf(tx, actor, row);
  return possible && { userId: row.heldById, value: possible.value };
}

const filtersOf = (actor: Actor, query: Query): SQL | undefined =>
  and(
    query.view ? viewOf(actor, query.view) : undefined,
    query.kind ? eq(cases.kind, query.kind) : undefined,
    query.branchId
      ? or(eq(cases.branchId, query.branchId), eq(cases.otherBranchId, query.branchId))
      : undefined,
    query.open === undefined
      ? undefined
      : query.open
        ? isNull(cases.closedAt)
        : isNotNull(cases.closedAt),
    query.late ? IS_LATE : undefined,
    query.number ? eq(shipments.number, query.number) : undefined,
  );

function afterCursor(cursor: string, isClosed: boolean): SQL | undefined {
  if (isClosed) return lt(cases.id, Number.parseInt(cursor, 10) || 0);
  const [time = "", id = ""] = cursor.split("_");
  const at = new Date(time);
  // مؤشر لم يصدر منا: لا صفوف بعده
  if (Number.isNaN(at.getTime())) return sql`false`;
  return or(
    gt(cases.dueAt, at),
    and(eq(cases.dueAt, at), gt(cases.id, Number.parseInt(id, 10) || 0)),
  );
}

/** نقد المنقطع قد يُعدّ إذا رجع، ونقد الشحنة قد لا يكون عُدّ بعد. من يعدّه لا يعرفه قبلها */
const visibleValue = (actor: Actor): SQL<number | null> =>
  countsCash(actor)
    ? sql`case when ${CASH_NOT_COUNTED}
        or (${cases.kind} = 'courier_absent' and ${cases.closedAt} is null)
        then null else ${cases.value} end`.mapWith(cases.value)
    : sql`${cases.value}`.mapWith(cases.value);

const rowsWhere = (
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  { order = [], after, limit }: { order?: SQL[]; after?: SQL | undefined; limit: number },
) =>
  tx
    .select({
      row: cases,
      value: visibleValue(actor),
      number: shipments.number,
      merchantName: merchants.name,
      branchName: branchNameOf(cases.branchId),
    })
    .from(cases)
    .leftJoin(shipments, eq(shipments.id, cases.shipmentId))
    .leftJoin(merchants, eq(merchants.id, cases.merchantId))
    .where(and(where, after))
    .orderBy(...order)
    .limit(limit);
type Found = Awaited<ReturnType<typeof rowsWhere>>[number];

async function rulesOf(tx: Tx, found: { row: CaseRow }[]): Promise<Rules> {
  const rules: Rules = new Map();
  for (const id of new Set(found.map(({ row }) => row.branchId))) {
    rules.set(id, (await workplaceOf(tx, id)).rules);
  }
  return rules;
}

const caseOf = (
  actor: Actor,
  { row, value, number, merchantName, branchName }: Found,
  rules: Rules,
): Case => ({
  id: row.id,
  kind: row.kind,
  stage: row.stage,
  level: row.level,
  ownerName: row.ownerName,
  isMine: row.ownerId === actor.id,
  dueAt: row.closedAt ? null : row.dueAt.toISOString(),
  waitingFor: row.waitingFor,
  number,
  merchantName,
  closingId: row.closingId,
  transferId: row.transferId,
  boxCheckId: row.boxCheckId,
  branchName,
  heldByName: row.heldByName,
  value,
  note: row.note,
  openedByName: row.openedByName,
  openedAt: row.openedAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
  outcome: row.outcome,
  decisionNote: row.decisionNote,
  decisions: decisionsFor(actor, row, rules.get(row.branchId) ?? INITIAL_WORK_RULES),
});

async function shipmentOf(
  tx: Tx,
  actor: Actor,
  id: number | null,
): Promise<CaseDetail["shipment"]> {
  if (id === null) return null;
  const [row] = await tx
    .select({
      number: shipments.number,
      status: shipments.status,
      direction: shipments.direction,
      merchantName: shipments.merchantName,
      recipientName: shipments.recipientName,
      codAmount: visibleAmount(actor),
      declaredValue: shipments.declaredValue,
      fee: shipments.fee,
      currentBranchName: branchNameOf(shipments.currentBranchId),
      holderName: shipments.holderName,
    })
    .from(shipments)
    .where(eq(shipments.id, id));
  return row ?? null;
}

const eventsOf = async (tx: Tx, caseId: number): Promise<CaseDetail["events"]> =>
  (
    await tx
      .select()
      .from(caseEvents)
      .where(eq(caseEvents.caseId, caseId))
      .orderBy(asc(caseEvents.id))
  ).map(({ id, at, kind, actorName, note }) => ({
    id,
    at: at.toISOString(),
    kind,
    actorName,
    note,
  }));
