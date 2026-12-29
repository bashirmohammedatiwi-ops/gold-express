/** القضايا التي تطابق ما طلبه المستخدم، بترتيب عرضها */
import { type CaseView, can, type caseListQuery } from "@dahab/shared";
import { and, eq, gt, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { cases, compensations, merchants, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { CASH_NOT_COUNTED, countsCash } from "../../lib/hidden-cash.ts";
import { branchNameOf } from "../../lib/scope.ts";

type Query = z.output<typeof caseListQuery>;

export const IS_LATE = and(
  isNull(cases.closedAt),
  sql`${cases.stage} <> 'waiting'`,
  sql`${cases.dueAt} < now()`,
);

/** مع كل عرض للمفتوح، حتى يُقرأ من فهرسه ولا تُمسح قضايا السنين كلها */
const STILL_OPEN = isNull(cases.closedAt);

export const viewOf = (actor: Actor, view: CaseView): SQL | undefined => {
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

/** الفرع صاحب القضية أو الفرع الثاني المعني بها. نطاق الموظف شرط مستقل في كل قراءة. */
export const caseBranchFilter = (branchId: number | undefined) =>
  branchId ? or(eq(cases.branchId, branchId), eq(cases.otherBranchId, branchId)) : undefined;

export const filtersOf = (actor: Actor, query: Query): SQL | undefined =>
  and(
    query.view ? viewOf(actor, query.view) : undefined,
    query.kind ? eq(cases.kind, query.kind) : undefined,
    caseBranchFilter(query.branchId),
    query.open === undefined
      ? undefined
      : query.open
        ? isNull(cases.closedAt)
        : isNotNull(cases.closedAt),
    query.late ? IS_LATE : undefined,
    query.number ? eq(shipments.number, query.number) : undefined,
  );

export function afterCursor(cursor: string, isClosed: boolean): SQL | undefined {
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

export const rowsWhere = (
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
export type Found = Awaited<ReturnType<typeof rowsWhere>>[number];
