import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { agreementRates, agreements } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { holdSender, isJustSent, same } from "../../lib/sent-twice.ts";

type Rate = Pick<
  typeof agreementRates.$inferSelect,
  "originBranchId" | "areaId" | "governorate" | "isCenter" | "fee"
>;
type Terms = Pick<
  typeof agreements.$inferSelect,
  "merchantId" | "storeId" | "startsAt" | "endsAt" | "returnFee" | "reason"
>;

const lineOf = ({ originBranchId, areaId, governorate, isCenter, fee }: Rate) =>
  [originBranchId, areaId, governorate, isCenter, fee].join("|");
const linesOf = (rates: Rate[]) => rates.map(lineOf).sort().join("\n");

/** الاتفاق نفسه أعدّه الشخص نفسه قبل لحظة. لو كُتب مرتين لوافقت الإدارة على نسختين */
export async function proposedJustNow(
  tx: Tx,
  actor: Actor,
  terms: Terms,
  rates: Rate[],
): Promise<number | null> {
  await holdSender(tx, actor.id);
  const [before] = await tx
    .select({ id: agreements.id })
    .from(agreements)
    .where(
      and(
        eq(agreements.preparedBy, actor.id),
        eq(agreements.status, "pending"),
        isJustSent(agreements.preparedAt),
        eq(agreements.merchantId, terms.merchantId),
        eq(agreements.reason, terms.reason),
        same(agreements.storeId, terms.storeId),
        same(agreements.startsAt, terms.startsAt),
        same(agreements.endsAt, terms.endsAt),
        same(agreements.returnFee, terms.returnFee),
      ),
    )
    .limit(1);
  if (!before) return null;
  const written = await tx
    .select()
    .from(agreementRates)
    .where(eq(agreementRates.agreementId, before.id));
  return linesOf(written) === linesOf(rates) ? before.id : null;
}
