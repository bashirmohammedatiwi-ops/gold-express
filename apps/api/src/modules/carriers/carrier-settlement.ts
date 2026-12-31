/** التسوية بالصافي: ما عليها وما علينا يُغلقان معاً */
import { boxLine, type CarrierSettlement, carrierNet, type carrierSettleBody } from "@dahab/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierLines,
  carrierSettlements,
  merchantDues,
  merchants,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { boxOf, postEntry } from "../../lib/ledger.ts";
import { IS_READY, lockMerchantMoney } from "../payouts/dues.ts";
import { openPayout } from "../payouts/open-payout.ts";
import { type CarrierRecord, lockCarrier } from "./carrier-file.ts";
import { IS_UNSETTLED, type LineRow } from "./carrier-money.ts";

type SettleInput = z.output<typeof carrierSettleBody>;
type SettlementRow = typeof carrierSettlements.$inferSelect;
interface OpenAccount {
  lines: LineRow[];
  dues: { id: number; amount: number }[];
  theyOwe: number;
  weOwe: number;
}
interface Settling {
  carrier: CarrierRecord;
  open: OpenAccount;
  settlement: SettlementRow;
}

export const settlementView = (row: SettlementRow): CarrierSettlement => ({
  ...{ id: row.id, at: row.at.toISOString(), byName: row.byName },
  ...{ theyOwe: row.theyOwe, weOwe: row.weOwe },
  ...{ way: row.way, reference: row.reference, payoutId: row.payoutId },
});

const sumOf = (rows: readonly { amount: number }[]) =>
  rows.reduce((sum, { amount }) => sum + amount, 0);

/** كم انتظر مال ما سلّمته حتى سوّته */
function waitOf(lines: readonly LineRow[]) {
  const waits = lines
    .filter(({ kind }) => kind === "delivery")
    .map(({ at }) => Date.now() - at.getTime());
  const total = waits.reduce((sum, wait) => sum + wait, 0);
  return {
    deliveries: waits.length,
    waitedHours: Math.round(total / Math.max(1, waits.length) / 3_600_000),
  };
}

async function openAccount(tx: Tx, carrierId: number): Promise<OpenAccount> {
  return elevated(tx, async () => {
    const lines = await tx
      .select()
      .from(carrierLines)
      .where(
        and(
          eq(carrierLines.carrierId, carrierId),
          IS_UNSETTLED,
          eq(carrierLines.isDisputed, false),
        ),
      )
      .orderBy(asc(carrierLines.id))
      .for("update");
    const dues = await tx
      .select({ id: merchantDues.id, amount: merchantDues.amount })
      .from(merchantDues)
      .where(and(eq(merchantDues.merchantId, carrierId), IS_READY))
      .orderBy(asc(merchantDues.id));
    return { lines, dues, theyOwe: sumOf(lines), weOwe: sumOf(dues) };
  });
}

/** دفعت لنا الصافي، أو تساوى الحسابان */
async function takeNet(
  tx: Tx,
  actor: Actor,
  { carrier, open, settlement }: Settling,
): Promise<SettlementRow> {
  const { merchantId } = carrier;
  const net = carrierNet(open);
  const received =
    settlement.way === "transfer"
      ? { account: "bank" as const, change: net }
      : boxLine(boxOf(actor), net);
  await post(tx, actor, settlement, [
    ...(net > 0 ? [received] : []),
    { account: "carrier_due", merchantId, change: -open.theyOwe },
    { account: "merchant_due", merchantId, change: -open.weOwe },
  ]);
  const ids = open.dues.map(({ id }) => id);
  if (ids.length > 0) {
    await elevated(tx, () =>
      tx
        .update(merchantDues)
        .set({ settlementId: settlement.id, paidAt: settlement.at })
        .where(inArray(merchantDues.id, ids)),
    );
  }
  return settlement;
}

/** الصافي لها: ما عليها يُخصم من مستحقها، والباقي دفعة بموافقات دفعات التجار نفسها */
async function payNet(
  tx: Tx,
  actor: Actor,
  { carrier, open, settlement }: Settling,
): Promise<SettlementRow> {
  const { merchantId } = carrier;
  const merchant = await elevated(tx, async () =>
    onlyRow(await tx.select().from(merchants).where(eq(merchants.id, merchantId))),
  );
  if (open.theyOwe !== 0) {
    await elevated(tx, () =>
      tx.insert(merchantDues).values({
        ...{ merchantId, branchId: merchant.branchId, kind: "carrier_settled" },
        ...{ reason: `تسوية رقم ${settlement.id}`, amount: -open.theyOwe },
        ...{ settlementId: settlement.id, at: settlement.at, cashAt: settlement.at },
      }),
    );
    await post(tx, actor, settlement, [
      { account: "carrier_due", merchantId, change: -open.theyOwe },
      { account: "merchant_due", merchantId, change: -open.theyOwe },
    ]);
  }
  const payout = await openPayout(
    tx,
    merchant,
    { amount: null, method: "sent" },
    { status: "reviewed", preparedBy: actor.id, preparedByName: actor.fullName },
    { isSettlement: true },
  );
  return elevated(tx, async () =>
    onlyRow(
      await tx
        .update(carrierSettlements)
        .set({ payoutId: payout.id })
        .where(eq(carrierSettlements.id, settlement.id))
        .returning(),
    ),
  );
}

/** قبضت أجرتها فقط، أو تساوت أسطرها: تُسوّى بلا قيد، فلا نقد ولا دين تحرك */
async function post(
  tx: Tx,
  actor: Actor,
  { id, at }: SettlementRow,
  all: Parameters<typeof postEntry>[1]["lines"],
): Promise<void> {
  const lines = all.filter(({ change }) => change !== 0);
  if (lines.length === 0) return;
  await postEntry(tx, {
    ...{ kind: "carrier_settled", at, actor, branchId: null, note: `تسوية رقم ${id}` },
    lines,
  });
}

/** ما سوّته الشركة وصل نقده، فيصير جاهزاً لتجاره */
async function closeLines(tx: Tx, { carrier, open, settlement }: Settling): Promise<void> {
  if (open.lines.length === 0) return;
  await elevated(tx, async () => {
    await tx
      .update(carrierLines)
      .set({ settlementId: settlement.id })
      .where(
        inArray(
          carrierLines.id,
          open.lines.map(({ id }) => id),
        ),
      );
    const delivered = open.lines.filter(({ kind }) => kind === "delivery");
    if (delivered.length === 0) return;
    await tx
      .update(merchantDues)
      .set({ cashAt: settlement.at })
      .where(
        and(
          inArray(
            merchantDues.shipmentId,
            delivered.map(({ shipmentId }) => shipmentId),
          ),
          eq(merchantDues.carrierId, carrier.merchantId),
          isNull(merchantDues.cashAt),
          isNull(merchantDues.voidAt),
        ),
      );
  });
}

/** ما عليها وما علينا يُغلقان معاً، ولا يتحرك من النقد إلا الصافي */
export async function settleCarrier(
  tx: Tx,
  actor: Actor,
  carrierId: number,
  input: SettleInput,
  meta: RequestMeta,
): Promise<CarrierSettlement> {
  const carrier = await lockCarrier(tx, carrierId);
  await lockMerchantMoney(tx, carrierId);
  const open = await openAccount(tx, carrierId);
  const net = carrierNet(open);
  if (net !== input.net) {
    throw new AppError(409, "net_changed", "تغير الصافي بعد أن فتحت الصفحة. راجعه من جديد");
  }
  if (open.lines.length + open.dues.length === 0) {
    throw new AppError(409, "nothing_open", "لا شيء ينتظر التسوية");
  }
  // من غيّر ما عليها ثم أخذ نقدها يأخذ الفرق ولا يراه أحد
  if (open.lines.some(({ decidedBy }) => decidedBy === actor.id)) {
    throw forbidden("حسمتَ فرقاً في هذا الحساب، فيسوّيه غيرك");
  }
  if (net > 0 && input.way === null) throw invalidField("way", "اختر كيف وصل المبلغ");
  const settlement = await elevated(tx, async () =>
    onlyRow(
      await tx
        .insert(carrierSettlements)
        .values({
          ...{ carrierId, theyOwe: open.theyOwe, weOwe: open.weOwe },
          ...(net > 0 && { way: input.way, reference: input.reference }),
          ...{ byId: actor.id, byName: actor.fullName, ...waitOf(open.lines) },
        })
        .returning(),
    ),
  );
  const what: Settling = { carrier, open, settlement };
  const closed = net >= 0 ? await takeNet(tx, actor, what) : await payNet(tx, actor, what);
  await closeLines(tx, what);
  await writeAudit(tx, meta, {
    ...{ actor, action: "carrier.settled", entity: { id: carrierId, label: carrier.name } },
    after: {
      theyOwe: open.theyOwe,
      weOwe: open.weOwe,
      way: closed.way,
      payout: closed.payoutId,
    },
  });
  return settlementView(closed);
}
