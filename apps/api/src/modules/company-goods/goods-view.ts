/** بضاعة الشركة كما تُعرض: في القائمة، وفي ملف كل واحدة */
import {
  type CompanyGoods,
  type CompanyGoodsFile,
  type companyGoodsQuery,
  GOODS_DECIDE_DAYS,
  type GoodsDecision,
  type GoodsView,
} from "@dahab/shared";
import { and, asc, desc, eq, exists, inArray, lt, not, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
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
import { approvalsOf, type DecisionRow, type GoodsRow, goodsInScope } from "./goods-file.ts";
import { goodsStepsFor } from "./goods-rules.ts";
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
      return and(
        isStored,
        not(hasDecision(tx, inArray(goodsDecisions.status, ["waiting", "approved"]))),
      );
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
    return { ...page, items: await toGoods(tx, page.items) };
  });

export const goodsFile = (db: Db, actor: Actor, id: number): Promise<CompanyGoodsFile> =>
  db.asActor(actor, async (tx) => {
    const found = await rowsWhere(tx, and(eq(companyGoods.id, id), goodsInScope(actor)), 1);
    const [goods] = await toGoods(tx, found);
    const [seen] = found;
    if (!goods || !seen) throw notFound("البضاعة");
    const { row, description } = seen;
    const about = onlyRow(
      await elevated(tx, () =>
        tx
          .select({ openedBy: cases.openedBy, heldById: cases.heldById })
          .from(cases)
          .where(eq(cases.id, row.caseId)),
      ),
    );
    const live = await liveDecision(tx, id);
    const approvals = live ? await approvalsOf(tx, [live.id]) : [];
    const events = await tx
      .select()
      .from(goodsEvents)
      .where(eq(goodsEvents.goodsId, id))
      .orderBy(asc(goodsEvents.id));
    return {
      ...goods,
      description,
      photos: await photosWhere(
        tx,
        sql`${goodsPhotos.goodsId} = ${id}
        and ${goodsPhotos.decisionId} is null`,
      ),
      history: events.map(({ id: eventId, step, actorName, note, at }) => ({
        ...{ id: eventId, step, byName: actorName, note, at: at.toISOString() },
      })),
      steps: goodsStepsFor(actor, { row, decision: live, approvals, about }),
    };
  });

const liveDecision = async (tx: Tx, goodsId: number): Promise<DecisionRow | null> => {
  const [row] = await tx
    .select()
    .from(goodsDecisions)
    .where(
      and(
        eq(goodsDecisions.goodsId, goodsId),
        inArray(goodsDecisions.status, ["waiting", "approved"]),
      ),
    );
  return row ?? null;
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

async function toGoods(tx: Tx, found: readonly Found[]): Promise<CompanyGoods[]> {
  if (found.length === 0) return [];
  const rows = found.map(({ row }) => row);
  const borne = await bearersOf(tx, rows);
  const waits = await waitsOf(tx, rows);
  const decisions = await decisionsOf(
    tx,
    rows.map(({ id }) => id),
  );
  return found.map(({ row, number, branchName, storeName, carrierName }) => ({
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
    decision: decisions.get(row.id) ?? null,
  }));
}

/** آخر قرار في كل واحدة، ولو رُفض: من يقترح من جديد يقرأ سببه */
async function decisionsOf(tx: Tx, goodsIds: number[]): Promise<Map<number, GoodsDecision>> {
  const rows = await tx
    .selectDistinctOn([goodsDecisions.goodsId])
    .from(goodsDecisions)
    .where(inArray(goodsDecisions.goodsId, goodsIds))
    .orderBy(goodsDecisions.goodsId, desc(goodsDecisions.id));
  if (rows.length === 0) return new Map();
  const ids = rows.map(({ id }) => id);
  const approvals = await approvalsOf(tx, ids);
  const records = await photosWhere(tx, inArray(goodsPhotos.decisionId, ids));
  return new Map(
    rows.map((row) => [
      row.goodsId,
      {
        ...{ id: row.id, action: row.action, status: row.status, note: row.note },
        ...{ isIntact: row.isIntact, isPerishable: row.isPerishable, quotes: row.quotes },
        ...{ price: row.price, neededPeople: row.neededPeople, soldFor: row.soldFor },
        ...{ proposedByName: row.proposedByName, proposedAt: row.createdAt.toISOString() },
        approvedBy: approvals
          .filter(({ decisionId }) => decisionId === row.id)
          .map(({ actorName }) => actorName ?? ""),
        ...{ buyerName: row.buyerName, buyerPhone: row.buyerPhone },
        ...{ doneByName: row.doneByName, doneAt: row.doneAt?.toISOString() ?? null },
        witnessedByName: row.witnessedByName,
        recordPhotos: records
          .filter(({ decisionId }) => decisionId === row.id)
          .map(({ decisionId: _, ...photo }) => photo),
      },
    ]),
  );
}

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
