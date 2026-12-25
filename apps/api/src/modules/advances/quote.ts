/** سقف سلفة التاجر الآن: ما لم يصل ماله من شحناته، وتاريخه معنا، وما عليه */
import {
  type AdvanceQuote,
  advanceCeiling,
  advanceConditions,
  BIGGEST_SHIPMENT,
  CASE_KINDS,
  type MerchantAdvance,
  mostInTransit,
  problemOf,
  returnRateOf,
  transitShare,
} from "@dahab/shared";
import { and, asc, count, eq, inArray, isNull, not, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  earlyDues,
  merchantDues,
  type merchants,
  shipmentEvents,
  shipments,
} from "../../db/schema/index.ts";
import { IS_OPEN } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { daysWithUs, historyOf } from "../early-pay/suggestion.ts";
import { IS_EARLY, IS_HELD, IS_READY, UNPAID, WITH_EARLY } from "../payouts/dues.ts";

const STOPPING_CASES = CASE_KINDS.filter((kind) => problemOf(kind).stopsEarlyMoney);
const sumOf = (value: SQL, where?: SQL) =>
  sql<number>`coalesce(sum(${value}) ${where ? sql`filter (where ${where})` : sql``}, 0)`.mapWith(
    Number,
  );

export type Standing = Pick<MerchantAdvance, "conditions"> & { quote: AdvanceQuote };

/** قبل حد هذا التاجر، وقبل طرح ما بقي من سلفة مفتوحة. شحنات متاجره في كل الفروع تُحسب */
export async function standingOf(
  tx: Tx,
  merchant: typeof merchants.$inferSelect,
): Promise<Standing> {
  const { rules } = await workplaceOf(tx, merchant.branchId);
  return elevated(tx, async () => {
    const history = await historyOf(tx, merchant.id);
    const delivered = history.finished - history.returned;
    const biggest =
      delivered === 0 ? 0 : Math.floor((history.gross / delivered) * BIGGEST_SHIPMENT);
    const waiting = await waitingFor(tx, merchant.id, biggest);
    const moving = await movingFor(tx, merchant.id, {
      biggest,
      most: mostInTransit(history.delivered),
      days: rules.advanceTransitDays,
    });
    const facts = {
      proven: waiting.proven,
      unproven: waiting.unproven,
      inTransit: moving.amount,
      fees: waiting.fees + moving.fees,
      owes: await owedBy(tx, merchant.id),
      returnRate: returnRateOf(history),
    };
    const openCases = await stoppingCasesOf(tx, merchant.id);
    return {
      quote: {
        ...facts,
        transitShare: transitShare(facts.returnRate, rules),
        ceiling: advanceCeiling(facts, rules),
      },
      conditions: advanceConditions(
        { daysWithUs: daysWithUs(merchant), delivered, openCases },
        rules,
      ),
    };
  });
}

/** سُلّمت ولم يصل نقدها. ما يُدفع «عند التسليم» جاهز، فليس منها */
const waitingFor = async (tx: Tx, merchantId: number, biggest: number) => {
  const cash = sql`least(${merchantDues.cash}, ${biggest}::bigint)`;
  return onlyRow(
    await tx
      .select({
        proven: sumOf(cash, sql`${merchantDues.isProven}`),
        unproven: sumOf(cash, sql`not ${merchantDues.isProven}`),
        fees: sumOf(sql`${merchantDues.fee}`),
      })
      .from(merchantDues)
      .leftJoin(earlyDues, WITH_EARLY)
      .where(
        and(
          eq(merchantDues.merchantId, merchantId),
          eq(merchantDues.kind, "delivery"),
          UNPAID,
          isNull(merchantDues.cashAt),
          isNull(merchantDues.payoutId),
          not(IS_HELD),
          not(IS_EARLY),
        ),
      ),
  );
};

/** استلمناها ولم تُسلَّم، الأقدم أولاً. الراجع وما عليه قضية وما طال بقاؤه ليس منها */
async function movingFor(
  tx: Tx,
  merchantId: number,
  { biggest, most, days }: { biggest: number; most: number; days: number },
): Promise<{ amount: number; fees: number }> {
  const moving = tx
    .select({
      amount: sql<number>`least(${shipments.codAmount}, ${biggest}::bigint)`.as("amount"),
      fee: sql<number>`coalesce(${shipments.fee}, 0)`.as("fee"),
    })
    .from(shipments)
    .where(
      and(
        eq(shipments.merchantId, merchantId),
        IS_OPEN,
        sql`${shipments.status} <> 'new'`,
        eq(shipments.direction, "forward"),
        isNull(shipments.returnDecidedAt),
        sql`not exists (select 1 from ${cases}
          where ${cases.shipmentId} = ${shipments.id} and ${cases.closedAt} is null)`,
        sql`not exists (select 1 from ${shipmentEvents}
          where ${shipmentEvents.shipmentId} = ${shipments.id} and ${shipmentEvents.status} <> 'new'
            and ${shipmentEvents.at} < now() - make_interval(days => ${days}))`,
      ),
    )
    .orderBy(asc(shipments.id))
    .limit(most)
    .as("moving");
  return onlyRow(
    await tx
      .select({ amount: sumOf(sql`${moving.amount}`), fees: sumOf(sql`${moving.fee}`) })
      .from(moving),
  );
}

/** ما زادت به خصوماته على ماله الجاهز */
async function owedBy(tx: Tx, merchantId: number): Promise<number> {
  const { ready } = onlyRow(
    await tx
      .select({ ready: sumOf(sql`${merchantDues.amount}`) })
      .from(merchantDues)
      .where(and(eq(merchantDues.merchantId, merchantId), IS_READY)),
  );
  return Math.max(0, -ready);
}

async function stoppingCasesOf(tx: Tx, merchantId: number): Promise<number> {
  const { open } = onlyRow(
    await tx
      .select({ open: count() })
      .from(cases)
      .where(
        and(
          eq(cases.merchantId, merchantId),
          inArray(cases.kind, STOPPING_CASES),
          isNull(cases.closedAt),
        ),
      ),
  );
  return open;
}
