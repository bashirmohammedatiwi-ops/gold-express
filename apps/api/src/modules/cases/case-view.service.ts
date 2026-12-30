/** القضايا في قائمة واحدة، وملف كل منها، وأعدادها */
import {
  CASE_VIEW_CODES,
  type Case,
  type CaseCounts,
  type CaseDetail,
  type caseListQuery,
  type EvidencePhoto,
  INITIAL_WORK_RULES,
  type WorkRules,
} from "@dahab/shared";
import { and, asc, desc, eq, gte, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { caseEvents, cases, charges, compensations, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { chargesWhere } from "../charges/charge-view.ts";
import { chargeableOf } from "../charges/chargeable.ts";
import { goodsOfCase } from "../company-goods/goods-view.ts";
import { claimsOf } from "../compensations/claims.ts";
import { compensationsWhere, seesCompensations } from "../compensations/compensation-view.ts";
import { shipmentPhotosOf } from "../delivery-proof/shipment-photos.service.ts";
import { parcelPhotosOf } from "../merchant-shipments/parcel-photos.ts";
import { evidenceOf } from "../photos/photo-links.ts";
import type { CaseRow } from "./case-file.ts";
import { afterCursor, type Found, filtersOf, IS_LATE, rowsWhere, viewOf } from "./case-query.ts";
import { casesInScope, lateCashLeft, mayPropose, stepsFor } from "./case-rules.ts";
import { countersOf } from "./cash-counters.ts";
import { decisionsFor } from "./cash-decisions.ts";

type Query = z.output<typeof caseListQuery>;
/** ما تُعرف به قرارات كل قضية: أرقام فرعها، ومن عدّ نقدها */
interface Known {
  rules: Map<number | null, WorkRules>;
  counters: Map<number, string[]>;
}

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
      const known = await knownOf(tx, page.items);
      return { ...page, items: page.items.map((found) => caseOf(actor, found, known)) };
    });
  }

  get(actor: Actor, id: number): Promise<CaseDetail> {
    return this.#db.asActor(actor, async (tx) => {
      // نقرأ السجل أولاً حتى لا يُنسب رقم حدث أحدث إلى إسناد أقدم إذا تغيّر أثناء القراءة.
      const events = await eventsOf(tx, actor, id);
      const [found] = await rowsWhere(tx, actor, and(casesInScope(actor), eq(cases.id, id)), {
        limit: 1,
      });
      if (!found) throw notFound("القضية");
      const { row } = found;
      const claims = await claimsOf(tx, id);
      return {
        ...caseOf(actor, found, await knownOf(tx, [found])),
        shipment: await shipmentOf(tx, actor, row.shipmentId),
        events,
        photos: [
          ...(await evidenceOf(tx, { caseId: id })),
          ...(await doorPhotosOf(tx, row.shipmentId)),
        ],
        packed: row.shipmentId === null ? [] : await parcelPhotosOf(tx, row.shipmentId),
        compensations: seesCompensations(actor)
          ? await compensationsWhere(tx, actor, eq(compensations.caseId, id))
          : [],
        steps: stepsFor(actor, row, claims),
        canPropose: mayPropose(actor, row, claims),
        charge: (await chargesWhere(tx, actor, eq(charges.caseId, id), 1))[0] ?? null,
        chargeable: await chargeable(tx, actor, row),
        lateCash: lateCashLeft(actor, row),
        goodsId: await goodsOfCase(tx, actor, id),
      };
    });
  }

  counts(
    actor: Actor,
    { branchId, kind, view }: Pick<Query, "branchId" | "kind" | "view">,
  ): Promise<CaseCounts> {
    return this.#db.asActor(actor, async (tx) => {
      const scope = casesInScope(actor);
      const here = and(scope, filtersOf(actor, { branchId, kind }));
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
      // لا تمرّ القائمة الجانبية على قضايا السنين في كل تحديث. الأرشيف يطلب عدده عند فتحه.
      const closed = await tx.$count(
        cases,
        and(here, view === "closed" ? viewOf(actor, "closed") : gte(cases.closedAt, since)),
      );
      const many = sql<number>`count(*)::int`;
      const repeated = await tx
        .select({
          branchId: sql<number>`${cases.branchId}`,
          branchName: sql<string>`${branchNameOf(cases.branchId)}`,
          kind: cases.kind,
          count: many,
        })
        .from(cases)
        // إحصاء التكرار يُنسب إلى الفرع الأصلي فقط.
        .where(
          and(
            scope,
            branchId ? eq(cases.branchId, branchId) : undefined,
            isNotNull(cases.branchId),
            gte(cases.openedAt, since),
          ),
        )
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

async function knownOf(tx: Tx, found: { row: CaseRow }[]): Promise<Known> {
  const rules: Known["rules"] = new Map();
  for (const id of new Set(found.map(({ row }) => row.branchId))) {
    rules.set(id, (await workplaceOf(tx, id)).rules);
  }
  return {
    rules,
    counters: await countersOf(
      tx,
      found.map(({ row }) => row),
    ),
  };
}

const caseOf = (
  actor: Actor,
  { row, value, number, merchantName, branchName }: Found,
  { rules, counters }: Known,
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
  decisions: decisionsFor(actor, row, {
    rules: rules.get(row.branchId) ?? INITIAL_WORK_RULES,
    counters: counters.get(row.id) ?? [],
  }),
});

/** ما صوّره المندوب عند الزبون دليل في كل قضية على الشحنة */
const doorPhotosOf = async (tx: Tx, shipmentId: number | null): Promise<EvidencePhoto[]> =>
  shipmentId === null
    ? []
    : (await shipmentPhotosOf(tx, shipmentId)).flatMap(({ id, ...photo }) =>
        id === null ? [] : { ...photo, id, alsoInTicket: null },
      );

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
      wholeAmount: shipments.wholeAmount,
      fee: shipments.fee,
      currentBranchName: branchNameOf(shipments.currentBranchId),
      holderName: shipments.holderName,
    })
    .from(shipments)
    .where(eq(shipments.id, id));
  return row ?? null;
}

const eventsOf = async (tx: Tx, actor: Actor, caseId: number): Promise<CaseDetail["events"]> =>
  (
    await tx
      .select({
        id: caseEvents.id,
        at: caseEvents.at,
        kind: caseEvents.kind,
        actorName: caseEvents.actorName,
        note: caseEvents.note,
      })
      .from(caseEvents)
      .innerJoin(cases, eq(cases.id, caseEvents.caseId))
      .where(and(eq(caseEvents.caseId, caseId), casesInScope(actor)))
      .orderBy(asc(caseEvents.id))
  ).map(({ id, at, kind, actorName, note }) => ({
    id,
    at: at.toISOString(),
    kind,
    actorName,
    note,
  }));
