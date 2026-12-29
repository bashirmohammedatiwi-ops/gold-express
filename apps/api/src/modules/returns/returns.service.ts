/** قوائم الراجع: عددها، وما فيها، ولمن يذهب */
import {
  type Permission,
  type ReturnCounts,
  type ReturnGroup,
  type ReturnRow,
  type ReturnSize,
  reasonShown,
  type returnGroupsQuery,
  type returnListQuery,
} from "@dahab/shared";
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { branches, shipments, trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchesInScope, branchNameOf } from "../../lib/scope.ts";
import {
  IS_READY,
  inStoreOf,
  isOfAnother,
  isOurs,
  LISTS,
  ofSize,
  PLACE,
  stageAt,
} from "./return-lists.ts";

const COUNT = sql<number>`count(*)::int`;
/** بدقة ما في الرابط، فلا تتكرر شحنة بين دفعتين ولا تسقط */
const SINCE = sql`date_trunc('milliseconds', ${shipments.statusChangedAt})`;

/** من يقرأ عمل المخزن يقرأ راجعه */
export const RETURN_READERS: [Permission, ...Permission[]] = ["branches.read", "shipments.store"];

export class ReturnsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  counts(actor: Actor, branchId: number, size?: ReturnSize): Promise<ReturnCounts> {
    return this.#at(actor, branchId, async (tx) => {
      const sized = size && ofSize[size];
      const when = (list: SQL | undefined) => sql<number>`count(*) filter (where ${list})::int`;
      const [stored] = await tx
        .select({
          in_store: when(LISTS.in_store(branchId)),
          of_branches: when(LISTS.of_branches(branchId)),
          to_branches: when(LISTS.to_branches(branchId)),
        })
        .from(shipments)
        .where(and(inStoreOf(branchId), sized));
      if (!stored) throw new Error("count returned nothing");
      return {
        ...stored,
        from_branches: await tx.$count(shipments, and(LISTS.from_branches(branchId), sized)),
        to_merchants: await tx.$count(shipments, and(LISTS.to_merchants(branchId), sized)),
      };
    });
  }

  /** الأطول انتظاراً أولاً */
  list(actor: Actor, query: z.output<typeof returnListQuery>, size = PAGE) {
    const { branchId, merchantId, toBranchId, tripId } = query;
    return this.#at(actor, branchId, async (tx) => {
      const rows = await tx
        .select({
          id: shipments.id,
          number: shipments.number,
          recipientName: shipments.recipientName,
          merchantName: shipments.merchantName,
          storeName: shipments.storeName,
          originBranchName: branchNameOf(shipments.originBranchId),
          splitFromId: shipments.splitFromId,
          failureReason: shipments.failureReason,
          reasonText: shipments.reasonText,
          stage: stageAt(branchId),
          place: PLACE,
          tripId: shipments.tripId,
          since: shipments.statusChangedAt,
        })
        .from(shipments)
        .where(
          and(
            LISTS[query.list](branchId),
            query.size && ofSize[query.size],
            merchantId ? eq(shipments.merchantId, merchantId) : undefined,
            // في المخزن يذهب الراجع المحلي وحده إلى التاجر. متاجره الأخرى تُجمع حسب فرعها.
            merchantId && query.list === "in_store" ? isOurs(branchId) : undefined,
            toBranchId ? eq(shipments.originBranchId, toBranchId) : undefined,
            tripId ? eq(shipments.tripId, tripId) : undefined,
            query.cursor ? after(query.cursor) : undefined,
          ),
        )
        .orderBy(asc(SINCE), asc(shipments.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => `${row.since.toISOString()}_${row.id}`, size);
      return {
        ...page,
        items: page.items.map(
          ({ id: _, splitFromId, since, failureReason, reasonText, ...row }): ReturnRow => ({
            ...row,
            reason: failureReason && reasonShown({ failureReason, reasonText }),
            size: splitFromId === null ? "whole" : "part",
            since: since.toISOString(),
          }),
        ),
      };
    });
  }

  /** لمن يذهب ما في القائمة أو من أين يأتي. ما يُمسح منه الآن أكثر أولاً */
  groups(
    actor: Actor,
    { branchId, list, size }: z.output<typeof returnGroupsQuery>,
  ): Promise<ReturnGroup[]> {
    return this.#at(actor, branchId, async (tx) => {
      const where = and(LISTS[list](branchId), size && ofSize[size]);
      const groups =
        list === "from_branches"
          ? await byTrip(tx, where)
          : list === "to_merchants"
            ? await byMerchant(tx, branchId, where)
            : [
                ...(list === "in_store"
                  ? await byMerchant(tx, branchId, and(where, isOurs(branchId)))
                  : []),
                ...(await byBranch(tx, branchId, and(where, isOfAnother(branchId)))),
              ];
      return groups.sort((a, b) => b.waiting - a.waiting || b.count - a.count);
    });
  }

  #at<T>(actor: Actor, branchId: number, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
      return run(tx);
    });
  }
}

function after(cursor: string): SQL | undefined {
  const [at, id] = cursor.split("_");
  if (!Number(id) || Number.isNaN(Date.parse(at ?? ""))) return undefined;
  return sql`(${SINCE}, ${shipments.id})
    > (${at}::timestamptz, ${Number(id)})`;
}

async function byMerchant(tx: Tx, branchId: number, where: SQL | undefined) {
  const isHere = sql`${stageAt(branchId)} = 'on_shelf'`;
  const rows = await tx
    .select({
      id: shipments.merchantId,
      name: sql<string>`max(${shipments.merchantName})`,
      count: COUNT,
      waiting: sql<number>`count(*) filter (where ${isHere})::int`,
    })
    .from(shipments)
    .where(where)
    .groupBy(shipments.merchantId);
  return rows.map(
    ({ id, name, ...counts }): ReturnGroup => ({
      ...{ kind: "to_merchant", subject: name, subjectId: String(id), ...counts },
      ...{ toBranchId: null, at: null, isLate: false },
    }),
  );
}

/** ومعها رحلة مفتوحة إلى الفرع إن وُجدت، فيبدأ التحميل فيها */
async function byBranch(tx: Tx, branchId: number, where: SQL | undefined) {
  const rows = await tx
    .select({
      toBranchId: shipments.originBranchId,
      name: branchNameOf(shipments.originBranchId),
      count: COUNT,
      waiting: sql<number>`count(*) filter (where ${IS_READY})::int`,
    })
    .from(shipments)
    .where(where)
    .groupBy(shipments.originBranchId);
  if (rows.length === 0) return [];
  const open = await tx
    .select({ id: trips.id, toBranchId: trips.toBranchId, expectedAt: trips.expectedAt })
    .from(trips)
    .where(and(eq(trips.fromBranchId, branchId), eq(trips.status, "loading")))
    .orderBy(asc(trips.expectedAt), asc(trips.id));
  const firstByDestination = new Map<number, (typeof open)[number]>();
  for (const trip of open) {
    if (!firstByDestination.has(trip.toBranchId)) firstByDestination.set(trip.toBranchId, trip);
  }
  return rows.map(({ name, ...row }): ReturnGroup => {
    const trip = firstByDestination.get(row.toBranchId);
    return {
      ...{ kind: "load", subject: name, subjectId: trip ? String(trip.id) : null, ...row },
      ...{ at: trip?.expectedAt.toISOString() ?? null, isLate: false },
    };
  });
}

async function byTrip(tx: Tx, where: SQL | undefined) {
  const rows = await tx
    .select({ tripId: shipments.tripId, count: COUNT })
    .from(shipments)
    .where(where)
    .groupBy(shipments.tripId);
  const counts = new Map(rows.map(({ tripId, count }) => [tripId, count]));
  const ids = rows.flatMap(({ tripId }) => tripId ?? []);
  if (ids.length === 0) return [];
  const coming = await tx
    .select({
      id: trips.id,
      from: branchNameOf(trips.fromBranchId),
      expectedAt: trips.expectedAt,
      arrivedAt: trips.arrivedAt,
    })
    .from(trips)
    .where(inArray(trips.id, ids));
  return coming.map(({ id, from, expectedAt, arrivedAt }): ReturnGroup => {
    const count = counts.get(id) ?? 0;
    return {
      ...{ kind: "arrive", subject: from, subjectId: String(id), toBranchId: null },
      ...{ count, waiting: count, at: expectedAt.toISOString() },
      isLate: arrivedAt === null && expectedAt < new Date(),
    };
  });
}
