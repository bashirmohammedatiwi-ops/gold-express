/** شحنات التقرير: ما وقع منها في أيامه بأساس التاريخ المختار، داخل نطاق من يسأل */
import { addDays, can, type DateBasis } from "@dahab/shared";
import { and, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import { shipmentFacts, storeEntries } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { forbidden } from "../../lib/errors.ts";
import { branchIdsOfRegion, inBranches, qualified } from "../../lib/scope.ts";
import { startOf } from "../../lib/today.ts";
import { onDays } from "../shipments/shipment-filters.ts";

const facts = shipmentFacts;

/**
 * شرط الشحنات نفسه في السيرفر، والقاعدة تفرضه في shipment_facts.
 * من لا يرى الشحنات يُرفض: القاعدة تعطيه صفراً، والصفر يُقرأ «لا شحنات».
 */
export function factsInScope(actor: Actor): SQL | undefined {
  if (!can(actor, "shipments.read")) throw forbidden();
  return actor.scope === "company"
    ? undefined
    : or(
        inBranches(actor, facts.originBranchId),
        inBranches(actor, facts.destinationBranchId),
        inBranches(actor, facts.currentBranchId),
        inBranches(actor, facts.nextBranchId),
      );
}

/** خرجت من المكان أو تصل إليه: هذا ما يخص الفرع عند من يديره */
export const touching = ({
  regionId,
  branchId,
}: {
  regionId?: number | undefined;
  branchId?: number | undefined;
}): SQL | undefined =>
  and(
    regionId
      ? sql`(${facts.originBranchId} in ${branchIdsOfRegion(regionId)}
          or ${facts.destinationBranchId} in ${branchIdsOfRegion(regionId)})`
      : undefined,
    branchId
      ? sql`(${facts.originBranchId} = ${branchId} or ${facts.destinationBranchId} = ${branchId})`
      : undefined,
  );

/** أكثر الشحنات تدخل المخزن خلال أيام من إضافتها. ما تأخر عنها قليل، فيُقرأ واحدة واحدة */
const SOON_DAYS = 4;

interface Cohort {
  basis: DateBasis;
  from: string;
  to: string;
  /** ما يُقرأ منها. غيره لا يُطلب من القاعدة، فيكفيها الفهرس */
  columns: PgColumn[];
  where: SQL | undefined;
}

/** جدول اسمه shipment_facts فيه شحنات التقرير وحدها. لكل أساس فهرس فيه كل ما يُعدّ */
export async function cohort(tx: Tx, { basis, from, to, columns, where }: Cohort): Promise<SQL> {
  const read = (...conditions: (SQL | undefined)[]) => sql`${selected(columns)} from ${facts}
    where ${and(...conditions, where)}`;
  switch (basis) {
    case "created":
      return named(read(...onDays(facts.createdAt, from, to)));
    case "out":
      return named(read(...onDays(facts.wentOutAt, from, to)));
    case "ended":
      return named(
        read(
          sql`${facts.status} in ('delivered', 'partially_delivered', 'returned')`,
          ...onDays(facts.statusChangedAt, from, to),
        ),
      );
    case "stored":
      return named(await stored(tx, { from, to, columns, where }));
  }
}

const selected = (columns: PgColumn[]) => sql`select ${sql.join(columns.map(qualified), sql`, `)}`;
const named = (select: SQL) => sql`(${select}) as ${sql.identifier("shipment_facts")}`;

async function stored(tx: Tx, { from, to, columns, where }: Omit<Cohort, "basis">): Promise<SQL> {
  const soon = addDays(from, -SOON_DAYS);
  const entered = and(...onDays(storeEntries.at, from, to));
  const most = sql`${selected(columns)} from ${storeEntries}
    join ${facts} on ${facts.id} = ${storeEntries.shipmentId}
    where ${and(entered, ...onDays(facts.createdAt, soon, to), where)}`;
  // رقم أُعطي قبل ذلك اليوم. يُقرأ وحده أولاً، فتعرف القاعدة أن ما قبله قليل
  const { rows } = await tx.execute<{ after: string | null }>(
    sql`select after from shipment_ids_between(${startOf(addDays(soon, 1))}, null)`,
  );
  const last = rows[0]?.after ?? null;
  if (last === null) return most;
  // offset 0 يُبقيها شحنة شحنة، والجمع يمنع المرور على كل الأرقام الأقدم بدل أيام الدخول
  return sql`${most} union all
    select late.* from ${storeEntries} cross join lateral (
      ${selected(columns)} from ${facts} where ${and(
        sql`${facts.id} = ${storeEntries.shipmentId}`,
        sql`${facts.createdAt} < ${startOf(soon)}`,
        where,
      )} offset 0) late
    where ${entered} and ${storeEntries.shipmentId} + 0 <= ${last}::bigint`;
}

/** جمع شهر الشركة في الذاكرة بلا ملفات مؤقتة. للقراءة الواحدة وحدها */
export const withRoom = (tx: Tx) => tx.execute(sql`select set_config('work_mem', '64MB', true)`);
