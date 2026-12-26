/** أرقام التاجر التي يُبنى عليها الاقتراح. تُحسب عند فتح صفحته */
import {
  type EarlyPayFacts,
  type EarlyPaySuggestion,
  HISTORY_DAYS,
  RECENT_DAYS,
  suggestEarlyPay,
} from "@dahab/shared";
import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDebts, type merchants, shipments } from "../../db/schema/index.ts";
import { IS_DELIVERED } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";

const DAY = 86_400_000;
/** شحنة أقدم من هذا انتهت قبل المدة المحسوبة، إلا نادراً */
const LONGEST_LIFE_DAYS = 60;

export async function suggestionFor(
  tx: Tx,
  merchant: typeof merchants.$inferSelect,
): Promise<EarlyPaySuggestion> {
  const { rules } = await workplaceOf(tx, merchant.branchId);
  // شحنات متاجره في فروع أخرى تُحسب، ولو لم يرها من يفتح الصفحة
  return elevated(tx, async () => suggestEarlyPay(await factsOf(tx, merchant), rules));
}

/** ما انتهى له في آخر تسعين يوماً. gross مبالغ ما سُلّم منها كلها، وdelivered وnet لآخر ثلاثين */
export async function historyOf(tx: Tx, merchantId: number) {
  const now = Date.now();
  const historyFrom = new Date(now - HISTORY_DAYS * DAY);
  const recentFrom = new Date(now - RECENT_DAYS * DAY).toISOString();
  const isRecent = sql`${IS_DELIVERED} and ${shipments.statusChangedAt} >= ${recentFrom}`;
  return onlyRow(
    await tx
      .select({
        delivered: sql<number>`count(*) filter (where ${isRecent})::int`,
        net: sql<number>`coalesce(sum(${shipments.codAmount} - coalesce(${shipments.fee}, 0))
          filter (where ${isRecent}), 0)`.mapWith(Number),
        gross: sql<number>`coalesce(sum(${shipments.codAmount})
          filter (where ${IS_DELIVERED}), 0)`.mapWith(Number),
        finished: sql<number>`count(*)::int`,
        returned: sql<number>`count(*) filter (where ${shipments.status} = 'returned')::int`,
      })
      .from(shipments)
      .where(
        and(
          eq(shipments.merchantId, merchantId),
          gte(shipments.createdAt, new Date(historyFrom.getTime() - LONGEST_LIFE_DAYS * DAY)),
          gte(shipments.statusChangedAt, historyFrom),
          inArray(shipments.status, ["delivered", "partially_delivered", "returned"]),
          // القسم الراجع نتيجة تسليم لا شحنة رُفضت
          isNull(shipments.splitFromId),
        ),
      ),
  );
}

export const daysWithUs = ({ createdAt }: { createdAt: Date }): number =>
  Math.floor((Date.now() - createdAt.getTime()) / DAY);

async function factsOf(tx: Tx, merchant: typeof merchants.$inferSelect): Promise<EarlyPayFacts> {
  const now = Date.now();
  const historyFrom = new Date(now - HISTORY_DAYS * DAY);
  const debts = await tx
    .select()
    .from(merchantDebts)
    .where(
      and(
        eq(merchantDebts.merchantId, merchant.id),
        or(isNull(merchantDebts.until), gte(merchantDebts.until, historyFrom)),
      ),
    );
  const lengths = debts.map(({ since, until }) => (until?.getTime() ?? now) - since.getTime());
  return {
    ...(await historyOf(tx, merchant.id)),
    daysWithUs: daysWithUs(merchant),
    longestDebtDays: Math.floor(Math.max(0, ...lengths) / DAY),
  };
}
