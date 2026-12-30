/** أيام المندوب السابقة كما يراها هو، واعتراضه على نقص عُدّ عليه */
import {
  isBeingCharged,
  isoDayOf,
  type OwnDayClosing,
  type OwnDays,
  type OwnPastDay,
} from "@dahab/shared";
import { and, count, eq, gt, gte, inArray, isNull, lt, or, sql, sum } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, cashClosings, handovers, merchantDues } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { addEvent, type CaseRow, lockCase } from "../cases/case-file.ts";
import { type ClosingRecord, expectedOf } from "../cash/closing-view.ts";

const monthOf = (moment: Date): number => Number(isoDayOf(moment).slice(0, 7).replace("-", ""));
const startOf = (month: number): Date =>
  new Date(`${Math.floor(month / 100)}-${String(month % 100).padStart(2, "0")}-01T00:00:00+03:00`);
const before = (month: number): number => (month % 100 === 1 ? month - 89 : month - 1);
const after = (month: number): number => (month % 100 === 12 ? month + 89 : month + 1);

/** ما سلّمه بيده، وما على حسابه مما سلّمه من تحته: عمولته ونقده عنده */
const deliveriesOf = (courierId: string) =>
  and(
    or(eq(merchantDues.courierId, courierId), eq(merchantDues.collectedBy, courierId)),
    eq(merchantDues.kind, "delivery"),
    isNull(merchantDues.voidAt),
  );
const isOn = (courierId: string) => eq(merchantDues.courierId, courierId);
const DAY = sql<string>`to_char(${merchantDues.at} at time zone 'Asia/Baghdad', 'YYYY-MM-DD')`;
const paidPickupsOf = (courierId: string) =>
  and(eq(handovers.payCourierId, courierId), gt(handovers.courierPay, 0));
const PICKUP_DAY = sql<string>`to_char(${handovers.endedAt} at time zone 'Asia/Baghdad', 'YYYY-MM-DD')`;

/** أجر استلامه من التجار في كل يوم من هذا الشهر */
async function pickupDays(tx: Tx, courierId: string, month: number): Promise<Map<string, number>> {
  const rows = await tx
    .select({ day: PICKUP_DAY, pay: sum(handovers.courierPay).mapWith(Number) })
    .from(handovers)
    .where(
      and(
        paidPickupsOf(courierId),
        gte(handovers.endedAt, startOf(month)),
        lt(handovers.endedAt, startOf(after(month))),
      ),
    )
    .groupBy(PICKUP_DAY);
  return new Map(rows.map(({ day, pay }) => [day, pay]));
}
const NO_DELIVERY = { delivered: 0, commission: 0, closingIds: [] as number[] };

/** شهر واحد، الأحدث أولاً */
export function ownDays(
  tx: Tx,
  { id: courierId }: Actor,
  month = monthOf(new Date()),
): Promise<OwnDays> {
  const his = deliveriesOf(courierId);
  const inMonth = and(
    gte(merchantDues.at, startOf(month)),
    lt(merchantDues.at, startOf(after(month))),
  );
  return elevated(tx, async () => {
    const deliveries = await tx
      .select({
        day: DAY,
        delivered: count(),
        // من يعمل تحت مندوب: عمولة ما سلّمه ونقده في حساب الرئيسي
        commission: sql<number>`coalesce(sum(${merchantDues.commission})
          filter (where ${isOn(courierId)}), 0)`.mapWith(Number),
        closingIds: sql<number[]>`coalesce(array_agg(distinct ${merchantDues.closingId})
          filter (where ${merchantDues.closingId} is not null and ${isOn(courierId)}), '{}')`,
      })
      .from(merchantDues)
      .where(and(his, inMonth))
      .groupBy(DAY);
    const pickups = await pickupDays(tx, courierId, month);
    const known = new Map(deliveries.map((day) => [day.day, day]));
    // يوم استلم فيه من التجار ولم يسلّم شيئاً له أجره أيضاً
    const days = [...new Set([...known.keys(), ...pickups.keys()])]
      .sort()
      .reverse()
      .map((day) => ({
        ...(known.get(day) ?? { day, ...NO_DELIVERY }),
        pickupPay: pickups.get(day) ?? 0,
      }));
    const closings = await closingsOf(
      tx,
      days.flatMap(({ closingIds }) => closingIds),
    );
    const [older] = await tx
      .select({ at: merchantDues.at })
      .from(merchantDues)
      .where(and(his, lt(merchantDues.at, startOf(month))))
      .limit(1);
    const [olderPickup] = older
      ? []
      : await tx
          .select({ at: handovers.endedAt })
          .from(handovers)
          .where(and(paidPickupsOf(courierId), lt(handovers.endedAt, startOf(month))))
          .limit(1);
    // نقد يومين عُدّ مرة واحدة يظهر مع آخرهما
    const shown = new Set<number>();
    return {
      items: days.map(({ closingIds, ...day }) => ({
        ...day,
        closings: closingIds.flatMap((id) => {
          const closing = closings.get(id);
          if (!closing || shown.has(id)) return [];
          shown.add(id);
          return [closing];
        }),
      })),
      nextCursor: (older ?? olderPickup) ? before(month) : null,
    };
  });
}

/** كشف لا يزيد على سنة */
const MOST_MONTHS = 12;
export async function ownDaysSince(
  tx: Tx,
  actor: Actor,
  from = monthOf(new Date()),
): Promise<OwnPastDay[]> {
  const days: OwnPastDay[] = [];
  let month = monthOf(new Date());
  for (let read = 0; read < MOST_MONTHS && month >= from; read++) {
    const { items, nextCursor } = await ownDays(tx, actor, month);
    days.push(...items);
    if (nextCursor === null) break;
    month = nextCursor;
  }
  return days;
}

async function closingsOf(tx: Tx, ids: number[]): Promise<Map<number, OwnDayClosing>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({ closing: cashClosings, about: cases })
    .from(cashClosings)
    .leftJoin(cases, eq(cases.closingId, cashClosings.id))
    .where(inArray(cashClosings.id, ids));
  return new Map(
    rows.flatMap(({ closing, about }) => {
      const { id, counted, objectedAt } = closing;
      if (counted === null) return [];
      const view = {
        ...{ id, counted, difference: counted - expectedOf(closing) },
        isSettled: about !== null && about.closedAt !== null,
        objectedAt: objectedAt?.toISOString() ?? null,
        canObject: canObject(closing, about),
      };
      return [[id, view]];
    }),
  );
}

/** مرة واحدة، قبل أن تُحسم. بعد أن يبدأ إجراء تحميله له رد واعتراض فيه */
const canObject = (closing: ClosingRecord, about: CaseRow | null): boolean =>
  about?.kind === "cash_shortage" &&
  about.closedAt === null &&
  !isBeingCharged(about) &&
  closing.objectedAt === null;

/** يصل قضية النقص بكلماته، ويقرؤه من يقرر فيها */
export async function objectToShortage(
  tx: Tx,
  actor: Actor,
  closingId: number,
  note: string,
  meta: RequestMeta,
): Promise<void> {
  const his = and(eq(cashClosings.id, closingId), eq(cashClosings.courierId, actor.id));
  const [found] = await elevated(tx, () =>
    tx
      .select({ closing: cashClosings, caseId: cases.id })
      .from(cashClosings)
      .innerJoin(cases, eq(cases.closingId, cashClosings.id))
      .where(his),
  );
  if (!found) throw notFound("استلام النقد");
  const about = await lockCase(tx, found.caseId);
  // قُرئ قبل القفل، وقد يكون اعتراضه وصل من ضغطة أخرى
  const [closing] = await tx.select().from(cashClosings).where(his);
  if (!closing || closing.objectedAt !== null) return;
  if (!canObject(closing, about)) {
    throw new AppError(409, "case_settled", "حُسم هذا النقص، أو اقتُرح خصم لك فيه رد واعتراض");
  }
  await elevated(tx, () =>
    tx.update(cashClosings).set({ objectedAt: new Date() }).where(eq(cashClosings.id, closingId)),
  );
  await addEvent(tx, about.id, "objected", actor, note);
  await writeAudit(tx, meta, {
    actor,
    action: "courier.shortage_objected",
    entity: { id: String(about.id), label: `القضية ${about.id}` },
    branchId: closing.branchId,
    after: { note },
  });
}
