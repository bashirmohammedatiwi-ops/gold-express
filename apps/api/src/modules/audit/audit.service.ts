/** قراءة سجل التغييرات */
import {
  AUDIT_AMOUNT_HIDDEN,
  type AuditAction,
  type AuditList,
  actionsOf,
  auditKeysOf,
  type auditListQuery,
} from "@dahab/shared";
import { and, desc, eq, getViewSelectedFields, inArray, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { auditEntries, auditTerms, branchCovers, branches, roles } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { countsCash, receivesCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { auditInScope } from "../../lib/scope.ts";
import { endOf, startOf } from "../../lib/today.ts";

type Query = z.output<typeof auditListQuery>;

// لا من audit_log: فهرس البحث داخل السطر لا يعمل تحت سياسته
const entry = getViewSelectedFields(auditEntries);
const { at, id } = entry;
function conditionsOf(query: Query): (SQL | undefined)[] {
  const { group, action, field, number, branchId, userId, from, to, cursor } = query;
  const mentions = (terms: string[]) =>
    sql`${auditTerms(auditEntries)} && ${sql.param(terms)}::text[]`;
  return [
    group && inArray(auditEntries.action, actionsOf(group)),
    action && eq(auditEntries.action, action),
    field ? mentions(auditKeysOf(field)) : undefined,
    number && mentions([number]),
    branchId && eq(auditEntries.branchId, branchId),
    userId && or(eq(auditEntries.actorId, userId), eq(auditEntries.entityId, userId)),
    from && sql`${at} >= ${startOf(from)}`,
    to && sql`${at} < ${endOf(to)}`,
    cursor &&
      sql`(${at}, ${id}) < (select seen.at, seen.id from audit_log seen where seen.id = ${cursor})`,
  ].map((condition) => condition || undefined);
}

type Values = Record<string, unknown> | null;
/**
 * من يعدّ نقد المندوب يعرف هنا مبلغ شحنة لم يعدّها بعد، ومن يستلم التوريد يعرف كم أُرسل إليه.
 * يُخفى المبلغ عنهما دائماً: يظهر في صفحة صاحبه بعد العدّ، ولا نسأل عن كل سطر هل عُدّ.
 */
function hiderFor(actor: Actor): (action: AuditAction, values: Values) => Values {
  const counts = countsCash(actor);
  const receives = receivesCash(actor);
  const hiddenIn = (action: AuditAction): readonly string[] => {
    if (counts && /^(own_)?shipment\./.test(action)) return ["codAmount"];
    if (counts && action === "cash.refund_too_high") return ["amount"];
    return receives && action.startsWith("cash.transfer_") ? ["amount", "required"] : [];
  };
  return (action, values) => {
    const hidden = values === null ? [] : hiddenIn(action).filter((field) => values[field] != null);
    if (hidden.length === 0) return values;
    return { ...values, ...Object.fromEntries(hidden.map((one) => [one, AUDIT_AMOUNT_HIDDEN])) };
  };
}

export class AuditService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: Query, size = PAGE): Promise<AuditList> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ entry, branchName: branches.name, coverRole: roles.label })
        .from(auditEntries)
        .leftJoin(branches, eq(branches.id, auditEntries.branchId))
        .leftJoin(branchCovers, eq(branchCovers.id, auditEntries.coverId))
        .leftJoin(roles, eq(roles.key, branchCovers.role))
        .where(and(auditInScope(actor, auditEntries), ...conditionsOf(query)))
        // بالوقت لا برقم السطر: يوم من الشهر الماضي يُقرأ من مكانه في الفهرس
        .orderBy(desc(auditEntries.at), desc(auditEntries.id))
        .limit(size + 1);
      const hides = hiderFor(actor);
      const page = pageOf(rows, (row) => row.entry.id, size);
      return {
        ...page,
        items: page.items.map(({ entry, branchName, coverRole }) => ({
          id: entry.id,
          at: entry.at.toISOString(),
          action: entry.action,
          actorName: entry.actorName,
          onSelf: entry.actorId !== null && entry.actorId === entry.entityId,
          entityLabel: entry.entityLabel,
          branchName,
          coverRole,
          before: hides(entry.action, entry.before),
          after: hides(entry.action, entry.after),
          ip: entry.ip,
        })),
      };
    });
  }
}
