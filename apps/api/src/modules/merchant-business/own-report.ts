/** تقرير أيام يختارها التاجر. أساسه واحد: الطلبات التي أُضيفت في هذه الأيام، وما صار بها */
import {
  arrivedPerHundred,
  FAILURE_REASONS,
  memberCan,
  type OwnBusinessReport,
  type ownBusinessReportQuery,
} from "@dahab/shared";
import { and, eq, gte, inArray, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { shipments, stores } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { IS_DELIVERED, IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { IS_RETURNED } from "../merchant-shipments/own-filters.ts";

const count = (where: SQL) => sql<number>`(count(*) filter (where ${where}))::int`;
const sum = (column: typeof shipments.codAmount | typeof shipments.fee) =>
  sql`coalesce(sum(${column}) filter (where ${IS_DELIVERED}), 0)`.mapWith(Number);

/** قراءة واحدة تعطي المجموع، وكل محافظة ومتجر وسبب */
const FIGURES = {
  created: sql<number>`count(*)::int`,
  arrived: count(IS_DELIVERED),
  returned: count(IS_RETURNED),
  running: count(sql`${IS_OPEN} and not ${IS_RETURNED}`),
  cancelled: count(sql`${shipments.status} = 'cancelled'`),
  lost: count(sql`${shipments.status} = 'lost'`),
  collected: sum(shipments.codAmount),
  fees: sum(shipments.fee),
  governorate: shipments.governorate,
  storeId: shipments.storeId,
  reason: shipments.failureReason,
  channelId: shipments.channelId,
  channelName: sql<string | null>`max(${shipments.channelName})`,
  channelStore: sql<string | null>`max(${shipments.storeName})`,
  pieces: sql`coalesce(sum(${shipments.pieces}),0)`.mapWith(Number),
  /** البتات الغائبة تحدد إن كان الصف للكل أو لإحدى مجموعات التقرير */
  group: sql<number>`grouping(${shipments.governorate}, ${shipments.storeId}, ${shipments.failureReason}, ${shipments.channelId})`,
};
const [ALL, BY_GOVERNORATE, BY_STORE, BY_REASON, BY_CHANNEL] = [15, 7, 11, 13, 14];

export const ownReport = (
  db: Db,
  member: Member,
  { from, to, storeId }: z.output<typeof ownBusinessReportQuery>,
): Promise<OwnBusinessReport> =>
  db.asMember(member, async (tx) => {
    const rows = await tx
      .select(FIGURES)
      .from(shipments)
      .where(
        and(
          shipmentsOfMember(member),
          gte(shipments.createdAt, startOf(from)),
          lt(shipments.createdAt, endOf(to)),
          // قسم رجع من طلب وصل ليس طلباً آخر
          isNull(shipments.splitFromId),
          storeId === undefined ? undefined : eq(shipments.storeId, storeId),
        ),
      )
      .groupBy(
        sql`grouping sets ((), (${shipments.governorate}), (${shipments.storeId}), (${shipments.failureReason}),(${shipments.channelId}))`,
      );
    const of = (group: number | undefined) => rows.filter((row) => row.group === group);
    const [all] = of(ALL);
    if (!all) throw new Error("a report always has its total row");
    const { created, arrived, returned, running, cancelled, lost, collected, fees } = all;
    const seesFee = memberCan(member, "fee.read");
    const byStore = of(BY_STORE);
    const names = await namesOf(
      tx,
      byStore.flatMap((row) => row.storeId ?? []),
    );
    return {
      ...{ created, arrived, returned, running, cancelled, lost },
      arrivedPerHundred: arrivedPerHundred(all),
      ...{ collected, fees: seesFee ? fees : null, net: seesFee ? collected - fees : null },
      channels: of(BY_CHANNEL)
        .map((row) => ({
          channelId: row.channelId,
          channelName: row.channelName,
          storeName: row.channelId === null ? null : row.channelStore,
          pieces: row.pieces,
          collected: row.collected,
          ...outcomeOf(row),
        }))
        .sort(moreFirst),
      reasons: of(BY_REASON)
        .filter((row) => row.returned > 0)
        .map((row) => ({
          reason: row.reason,
          text: row.reason ? FAILURE_REASONS[row.reason] : "بلا سبب مسجل",
          count: row.returned,
        }))
        .sort((a, b) => b.count - a.count),
      governorates: of(BY_GOVERNORATE)
        .map((row) => ({ governorate: row.governorate, ...outcomeOf(row) }))
        .sort(moreFirst),
      stores: byStore
        .map((row) => ({
          ...{ storeId: row.storeId, storeName: names.get(row.storeId ?? 0) ?? null },
          ...outcomeOf(row),
        }))
        .sort(moreFirst),
    };
  });

type Outcome = Pick<OwnBusinessReport, "created" | "arrived" | "returned">;
const outcomeOf = ({ created, arrived, returned }: Outcome): Outcome => ({
  created,
  arrived,
  returned,
});
const moreFirst = (a: Outcome, b: Outcome): number => b.created - a.created;

async function namesOf(tx: Tx, ids: readonly number[]): Promise<Map<number, string>> {
  const rows = await tx
    .select({ id: stores.id, name: stores.name })
    .from(stores)
    .where(inArray(stores.id, [...ids]));
  return new Map(rows.map(({ id, name }) => [id, name]));
}
