/** بضاعة الشركة كما تُعرض: في القائمة، وفي ملف كل واحدة */
import {
  type CompanyGoods,
  type CompanyGoodsFile,
  can,
  type companyGoodsQuery,
  GOODS_DECIDE_DAYS,
  type GoodsDecision,
  type GoodsView,
  type Photo,
} from "@dahab/shared";
import { and, asc, desc, eq, exists, inArray, lt, not, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  cases,
  companyGoods,
  goodsDecisions,
  goodsEvents,
  goodsPhotos,
  merchants,
  photos,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { photoOf } from "../photos/photo-links.ts";
import { bearersOf } from "./goods-bearers.ts";
import {
  approvalsOf,
  type DecisionRow,
  type EventRow,
  type GoodsPeople,
  type GoodsRow,
  goodsInScope,
  LIVE_DECISION,
} from "./goods-file.ts";
import { GOODS_READERS, goodsStepsFor } from "./goods-rules.ts";
import { IS_FREE, waitsOf } from "./goods-waits.ts";

type Query = z.output<typeof companyGoodsQuery>;

const hasDecision = (tx: Tx, status: SQL) =>
  exists(
    tx
      .select({ id: goodsDecisions.id })
      .from(goodsDecisions)
      .where(and(eq(goodsDecisions.goodsId, companyGoods.id), status)),
  );
const isInView = (tx: Tx, view: GoodsView): SQL | undefined => {
  const isStored = eq(companyGoods.status, "stored");
  switch (view) {
    case "stored":
      return and(isStored, not(hasDecision(tx, inArray(goodsDecisions.status, LIVE_DECISION))));
    case "deciding":
      return and(isStored, hasDecision(tx, eq(goodsDecisions.status, "waiting")));
    case "doing":
      return sql`(${companyGoods.status} = 'theirs' or (${isStored} and ${hasDecision(tx, eq(goodsDecisions.status, "approved"))}))`;
    case "awaited":
      return eq(companyGoods.status, "awaited");
    case "done":
      return inArray(companyGoods.status, ["given", "sold", "destroyed", "returned", "lost"]);
  }
};

/** يمكن بيعها منذ شهر ولم يقترح أحد شيئاً، أو لم يوافق */
const isLate = and(
  sql`${companyGoods.freeAt} < now() - make_interval(days => ${GOODS_DECIDE_DAYS})`,
  IS_FREE,
);

export const listCompanyGoods = (
  db: Db,
  actor: Actor,
  { view, branchId, late, cursor }: Query,
  size = PAGE,
) =>
  db.asActor(actor, async (tx) => {
    // الموانع في قضايا قد لا يراها هذا المستخدم، فتُقرأ أرقامها بصلاحية النظام
    const isOld = late
      ? inArray(
          companyGoods.id,
          await elevated(tx, () =>
            tx
              .select({ id: companyGoods.id })
              .from(companyGoods)
              .where(and(eq(companyGoods.status, "stored"), isLate))
              .then((rows) => rows.map(({ id }) => id)),
          ),
        )
      : undefined;
    const found = await rowsWhere(
      tx,
      and(
        goodsInScope(actor),
        isInView(tx, view),
        isOld,
        branchId ? eq(companyGoods.branchId, branchId) : undefined,
        cursor ? lt(companyGoods.id, cursor) : undefined,
      ),
      size + 1,
    );
    const page = pageOf(found, ({ row }) => row.id, size);
    return { ...page, items: await toGoods(tx, actor, page.items) };
  });

export const goodsFile = (db: Db, actor: Actor, id: number): Promise<CompanyGoodsFile> =>
  db.asActor(actor, async (tx) => {
    const found = await rowsWhere(tx, and(eq(companyGoods.id, id), goodsInScope(actor)), 1);
    const [goods] = await toGoods(tx, actor, found);
    const [seen] = found;
    if (!goods || !seen) throw notFound("البضاعة");
    const events = await tx
      .select()
      .from(goodsEvents)
      .where(eq(goodsEvents.goodsId, id))
      .orderBy(asc(goodsEvents.id));
    return {
      ...goods,
      description: seen.description,
      photos: await photosWhere(
        tx,
        sql`${goodsPhotos.goodsId} = ${id}
        and ${goodsPhotos.decisionId} is null`,
      ),
      history: events.map(({ id: eventId, step, actorName, note, at }) => ({
        ...{ id: eventId, step, byName: actorName, note, at: at.toISOString() },
      })),
    };
  });

/** بضاعة هذه القضية، أو التي فُتحت لأنها تأخرت */
export const goodsOfCase = async (tx: Tx, actor: Actor, caseId: number): Promise<number | null> => {
  if (!GOODS_READERS.some((permission) => can(actor, permission))) return null;
  const [row] = await tx
    .select({ id: companyGoods.id })
    .from(companyGoods)
    .where(
      and(
        goodsInScope(actor),
        or(eq(companyGoods.caseId, caseId), eq(companyGoods.lateCaseId, caseId)),
      ),
    )
    .limit(1);
  return row?.id ?? null;
};

interface Found {
  row: GoodsRow;
  number: string;
  description: string | null;
  branchName: string;
  storeName: string | null;
  carrierName: string | null;
}
const rowsWhere = (tx: Tx, where: SQL | undefined, limit: number): Promise<Found[]> =>
  tx
    .select({
      ...{ row: companyGoods, number: shipments.number, description: shipments.description },
      branchName: branchNameOf(companyGoods.branchId),
      storeName: sql<string | null>`${branchNameOf(companyGoods.heldAtId)}`,
      carrierName: merchants.name,
    })
    .from(companyGoods)
    .innerJoin(shipments, eq(shipments.id, companyGoods.shipmentId))
    .leftJoin(merchants, eq(merchants.id, companyGoods.carrierId))
    .where(where)
    .orderBy(desc(companyGoods.id))
    .limit(limit);

async function toGoods(tx: Tx, actor: Actor, found: readonly Found[]): Promise<CompanyGoods[]> {
  if (found.length === 0) return [];
  const rows = found.map(({ row }) => row);
  const borne = await bearersOf(tx, rows);
  const waits = await waitsOf(tx, rows);
  const people = await peopleOf(tx, rows);
  const decisions = await decisionsOf(
    tx,
    rows.map(({ id }) => id),
  );
  return found.map(({ row, number, branchName, storeName, carrierName }) => {
    const last = decisions.get(row.id);
    return {
      ...{ id: row.id, number, kind: row.kind, status: row.status, caseId: row.caseId },
      ...{ merchantId: row.merchantId, merchantName: row.merchantName, branchName },
      ...{ storeName, keeperName: row.keptByName, carrierName, cost: row.cost },
      employeeBears: borne.get(row.id)?.employee ?? 0,
      carrierBears: borne.get(row.id)?.carrier ?? 0,
      lateCaseId: row.lateCaseId,
      addedAt: row.createdAt.toISOString(),
      arriveBy: row.arriveBy?.toISOString() ?? null,
      storedAt: row.storedAt?.toISOString() ?? null,
      freeAt: row.freeAt?.toISOString() ?? null,
      waitsFor: row.status === "stored" ? (waits.get(row.id) ?? null) : null,
      decision: last ? decisionOf(last) : null,
      steps: goodsStepsFor(actor, {
        row,
        decision: last && isLive(last.row) ? last.row : null,
        approvals: last?.approvals ?? [],
        about: people.get(row.caseId) ?? { openedBy: null, heldById: null },
      }),
    };
  });
}

const isLive = ({ status }: DecisionRow): boolean => LIVE_DECISION.some((live) => live === status);

const peopleOf = async (tx: Tx, all: readonly GoodsRow[]): Promise<Map<number, GoodsPeople>> => {
  const rows = await elevated(tx, () =>
    tx
      .select({ id: cases.id, openedBy: cases.openedBy, heldById: cases.heldById })
      .from(cases)
      .where(
        inArray(
          cases.id,
          all.map(({ caseId }) => caseId),
        ),
      ),
  );
  return new Map(rows.map(({ id, ...people }) => [id, people]));
};

interface Decided {
  row: DecisionRow;
  approvals: EventRow[];
  records: Photo[];
}
/** آخر قرار في كل واحدة، ولو رُفض: من يقترح من جديد يقرأ سببه */
async function decisionsOf(tx: Tx, goodsIds: number[]): Promise<Map<number, Decided>> {
  const rows = await tx
    .selectDistinctOn([goodsDecisions.goodsId])
    .from(goodsDecisions)
    .where(inArray(goodsDecisions.goodsId, goodsIds))
    .orderBy(goodsDecisions.goodsId, desc(goodsDecisions.id));
  if (rows.length === 0) return new Map();
  const ids = rows.map(({ id }) => id);
  const approvals = await approvalsOf(tx, ids);
  const records = await photosWhere(tx, inArray(goodsPhotos.decisionId, ids));
  const ofIt = <T extends { decisionId: number | null }>(all: T[], { id }: DecisionRow) =>
    all.filter(({ decisionId }) => decisionId === id);
  return new Map(
    rows.map((row) => [
      row.goodsId,
      { row, approvals: ofIt(approvals, row), records: ofIt(records, row) },
    ]),
  );
}

const decisionOf = ({ row, approvals, records }: Decided): GoodsDecision => ({
  ...{ id: row.id, action: row.action, status: row.status, note: row.note },
  ...{ isIntact: row.isIntact, isPerishable: row.isPerishable, quotes: row.quotes },
  ...{ price: row.price, neededPeople: row.neededPeople, soldFor: row.soldFor },
  ...{ proposedByName: row.proposedByName, proposedAt: row.createdAt.toISOString() },
  approvedBy: approvals.map(({ actorName }) => actorName ?? ""),
  ...{ buyerName: row.buyerName, buyerPhone: row.buyerPhone },
  ...{ doneByName: row.doneByName, doneAt: row.doneAt?.toISOString() ?? null },
  witnessedByName: row.witnessedByName,
  recordPhotos: records,
});

const photosWhere = async (tx: Tx, where: SQL) =>
  (
    await tx
      .select({
        ...{ id: photos.id, takenAt: photos.takenAt, sentAt: photos.sentAt },
        decisionId: goodsPhotos.decisionId,
      })
      .from(goodsPhotos)
      .innerJoin(photos, eq(photos.id, goodsPhotos.photoId))
      .where(where)
      .orderBy(asc(photos.id))
  ).map(({ decisionId, ...photo }) => ({ ...photoOf(photo), decisionId }));
