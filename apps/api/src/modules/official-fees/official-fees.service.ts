/** ما تأخذه الدولة من أجورنا. يُحسب للعلم، ولا قيد له: القيد عندما يُدفع مصروفاً */
import {
  isoDayOf,
  type OfficialFee,
  type OfficialFeeMonth,
  type OfficialFees,
  type officialFeeBody,
  type officialFeeEndBody,
  officialFeeRate,
  TIME_ZONE,
} from "@dahab/shared";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branchDays, expenses, officialFees } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { holdSender } from "../../lib/sent-twice.ts";

const MONTHS_BACK = 11;

function onlyOffice(actor: Actor): void {
  if (actor.scope !== "company") throw forbidden("الرسوم الرسمية للإدارة العامة");
}

/** أول يوم في الشهر الذي مضى عليه هذا العدد من الأشهر */
function monthStart(monthsAgo: number): string {
  const [year = 0, month = 1] = isoDayOf(new Date()).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - monthsAgo, 1)).toISOString().slice(0, 10);
}

export class OfficialFeesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  read(actor: Actor): Promise<OfficialFees> {
    onlyOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      const fees = await tx
        .select()
        .from(officialFees)
        .orderBy(sql`${officialFees.endsOn} is not null`, desc(officialFees.id));
      return { fees, months: await monthsOf(tx, fees) };
    });
  }

  add(actor: Actor, input: z.output<typeof officialFeeBody>, meta: RequestMeta) {
    onlyOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      await holdSender(tx, actor.id);
      // الرسم نفسه يبدأ في اليوم نفسه مرتين يُحسب مرتين. وهو خطأ ولو كُتب بعد ساعة
      const [before] = await tx
        .select({ id: officialFees.id })
        .from(officialFees)
        .where(
          and(
            eq(officialFees.name, input.name),
            eq(officialFees.kind, input.kind),
            eq(officialFees.value, input.value),
            eq(officialFees.startsOn, input.startsOn),
            isNull(officialFees.endsOn),
          ),
        );
      if (before) return before;
      const { id } = onlyRow(await tx.insert(officialFees).values(input).returning());
      await writeAudit(tx, meta, {
        actor,
        action: "official_fee.added",
        entity: { id, label: input.name },
        after: { rate: officialFeeRate(input), startsOn: input.startsOn },
      });
      return { id };
    });
  }

  /** ينتهي مرة واحدة. رقمه الجديد رسم جديد يبدأ بعده */
  end(
    actor: Actor,
    id: number,
    { endsOn }: z.output<typeof officialFeeEndBody>,
    meta: RequestMeta,
  ): Promise<void> {
    onlyOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      const [fee] = await tx.select().from(officialFees).where(eq(officialFees.id, id));
      if (!fee) throw notFound("الرسم");
      if (endsOn < fee.startsOn) throw invalidField("endsOn", "قبل اليوم الذي بدأ فيه");
      const ended = await tx
        .update(officialFees)
        .set({ endsOn })
        .where(and(eq(officialFees.id, id), isNull(officialFees.endsOn)))
        .returning();
      if (ended.length === 0) throw invalidField("endsOn", "هذا الرسم منتهٍ");
      await writeAudit(tx, meta, {
        actor,
        action: "official_fee.ended",
        entity: { id, label: fee.name },
        after: { endsOn },
      });
    });
  }

  remove(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    onlyOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      const [gone] = await tx.delete(officialFees).where(eq(officialFees.id, id)).returning();
      if (!gone) throw notFound("الرسم");
      await writeAudit(tx, meta, {
        actor,
        action: "official_fee.removed",
        entity: { id, label: gone.name },
        before: { rate: officialFeeRate(gone), startsOn: gone.startsOn, endsOn: gone.endsOn },
      });
    });
  }
}

interface DayWork {
  day: string;
  delivered: number;
  revenue: number;
}

/** شهر بلا تسليم ولا دفع لا يظهر، إلا الحالي */
async function monthsOf(tx: Tx, fees: OfficialFee[]): Promise<OfficialFeeMonth[]> {
  const from = monthStart(MONTHS_BACK);
  const days = await tx
    .select({
      day: branchDays.day,
      delivered: sql<number>`sum(${branchDays.delivered})`.mapWith(Number),
      revenue: sql<number>`sum(${branchDays.fees})`.mapWith(Number),
    })
    .from(branchDays)
    .where(gte(branchDays.day, from))
    .groupBy(branchDays.day);
  const paidDay = sql<string>`(${expenses.paidAt} at time zone ${sql.raw(`'${TIME_ZONE}'`)})::date::text`;
  const paid = await tx
    .select({ day: paidDay, amount: sql<number>`sum(${expenses.amount})`.mapWith(Number) })
    .from(expenses)
    .where(and(eq(expenses.category, "fees"), eq(expenses.status, "paid"), gte(paidDay, from)))
    .groupBy(sql`1`);

  return Array.from({ length: MONTHS_BACK + 1 }, (_, monthsAgo) => monthStart(monthsAgo))
    .map((month) => {
      const isIn = ({ day }: { day: string }) => day.slice(0, 7) === month.slice(0, 7);
      const work = days.filter(isIn);
      return { month, ...totalOf(work), due: dueIn(work, fees), paid: sumOf(paid.filter(isIn)) };
    })
    .filter(({ delivered, paid }, monthsAgo) => monthsAgo === 0 || delivered > 0 || paid > 0);
}

const sumOf = (rows: { amount: number }[]) => rows.reduce((sum, { amount }) => sum + amount, 0);

const totalOf = (days: DayWork[]) => ({
  delivered: days.reduce((sum, { delivered }) => sum + delivered, 0),
  revenue: days.reduce((sum, { revenue }) => sum + revenue, 0),
});

/** تُجمع أيام الشهر ثم تُحسب النسبة، فلا تتراكم كسور كل يوم */
const dueIn = (days: DayWork[], fees: OfficialFee[]): OfficialFeeMonth["due"] =>
  fees.flatMap((fee) => {
    const inForce = days.filter(
      ({ day }) => day >= fee.startsOn && (fee.endsOn === null || day <= fee.endsOn),
    );
    if (inForce.length === 0) return [];
    const { delivered, revenue } = totalOf(inForce);
    const amount =
      fee.kind === "percent" ? Math.round((revenue * fee.value) / 100) : delivered * fee.value;
    return [{ feeId: fee.id, name: fee.name, amount }];
  });
