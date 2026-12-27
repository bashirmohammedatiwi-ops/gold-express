/**
 * تسليم قالته الشركة: ماذا وافق التاجر أن يرجع منها، وكم قبضت، وماذا إذا قالت لاحقاً غيره.
 * بعد تسليم جزئي للشحنة سطران عندها برقم واحد: الأصل الذي سُلّم، وما رجع منه.
 */
import { type CarrierMeaning, formatMoney } from "@dahab/shared";
import { and, eq, ne } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierParcels, type carrierUpdates, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import { agreedBack } from "../amounts/comes-back.ts";
import { needFollowUp } from "../follow-ups/follow-up-file.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { lineOf, saveLine } from "./carrier-money.ts";
import { whyPartWaits } from "./partial-refusal.ts";

type Said = Pick<typeof carrierUpdates.$inferSelect, "amount" | "note">;

export const isDelivery = (meaning: CarrierMeaning): boolean =>
  meaning === "delivered" || meaning === "partial";
export const impossible = (why: string) => new AppError(409, "impossible", why);

/** خبر التسليم للأصل، وما بعده لما رجع منه. من السطرين نأخذ ما يخصه الخبر، بأي الرقمين جاء */
export async function parcelOfNews(
  tx: Tx,
  parcelId: number,
  meaning: CarrierMeaning,
): Promise<number> {
  return elevated(tx, async () => {
    const { carrierId, shipmentId, originalId } = onlyRow(
      await tx
        .select({
          carrierId: carrierParcels.carrierId,
          shipmentId: carrierParcels.shipmentId,
          originalId: shipments.splitFromId,
        })
        .from(carrierParcels)
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .where(eq(carrierParcels.id, parcelId)),
    );
    if (isDelivery(meaning) && originalId === null) return parcelId;
    const [other] = await tx
      .select({ id: carrierParcels.id })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(
        and(
          eq(carrierParcels.carrierId, carrierId),
          ne(carrierParcels.status, "removed"),
          isDelivery(meaning) && originalId !== null
            ? eq(shipments.id, originalId)
            : eq(shipments.splitFromId, shipmentId),
        ),
      );
    return other?.id ?? parcelId;
  });
}

/**
 * ما وافق التاجر أن يرجع منها. بلا موافقته لا نعرف ما رجع ولا كم يصله، فلا يُسجل شيء.
 * وإذا وافق على قسم وقالت سُلّمت كلها، لا نخمّن أيهما حدث إلا إذا قبضت المتفق عليه.
 */
export async function agreedPart(
  tx: Tx,
  row: ShipmentRow,
  meaning: CarrierMeaning,
  said: number | null,
): Promise<AmountRow | null> {
  const agreed = await agreedBack(tx, row.id);
  if (meaning === "partial") {
    if (agreed) return agreed;
    throw impossible("سُلّم قسم منها. اتفقوا مع التاجر على المبلغ، ثم سجّلوا «سُلّم قسم منها»");
  }
  // قالت من قبل قسماً منها: كلها بمبلغها كله، وإلا فالجواب للتاجر
  const why = !agreed && said !== row.codAmount && (await whyPartWaits(tx, row.id));
  if (why) throw impossible(why);
  if (!agreed || said === row.codAmount) return agreed;
  throw impossible("وافق التاجر على قسم منها. اسألوا الشركة: سُلّم قسم منها أم كلها؟");
}

/** التاجر يقرر المبلغ، والشركة قبضت فعلاً: تتصل به المتابعة ولا تنتظر أن يفتح أحد ملف الشركة */
export async function askMerchant(tx: Tx, row: ShipmentRow, { amount, note }: Said): Promise<void> {
  const text = [amount !== null && `قبضت ${formatMoney(amount)}`, note].filter(Boolean).join("، ");
  await needFollowUp(tx, row, "carrier_partial", text || null, {
    ...{ party: "merchant", merchantDecides: true },
  });
}

/** قبضت غير مبلغنا: يقف هذا السطر وحده حتى يُحسم */
export async function compareAmount(tx: Tx, row: ShipmentRow, said: number | null): Promise<void> {
  if (said === null || said === row.codAmount) return;
  const line = await lineOf(tx, row.id, "delivery");
  if (line) await saveLine(tx, line.id, { saidCash: said, isDisputed: true });
}

/**
 * سجّلنا تسليمها، ثم قالت الشركة خبر تسليم آخر. المكرر false. وما خالف الأول يوقف مالها حتى
 * يُحسم، وما لا نستطيع أن نوقفه أو نسجله يُرفض بسببه فيظهر للمتابعة.
 */
export async function hearAgain(
  tx: Tx,
  row: ShipmentRow,
  meaning: CarrierMeaning,
  amount: number | null,
): Promise<{ isNew: boolean; problem: string | null }> {
  const line = await lineOf(tx, row.id, "delivery");
  const before = line?.saidCash ?? line?.cash ?? row.codAmount;
  const isOther = amount !== null && amount !== before;
  const isOpen = line !== null && line.settlementId === null && line.decidedByName === null;
  if (isOther && isOpen) {
    const isOurs = amount === line.cash;
    await saveLine(tx, line.id, { saidCash: isOurs ? null : amount, isDisputed: !isOurs });
  }
  if (meaning === "partial" && !(await hasPart(tx, row))) {
    const cash = amount === null ? "" : `، وقبضت ${formatMoney(amount)}`;
    const why = `سجّلنا أنها سُلّمت كلها، وتقول الآن: سُلّم قسم منها${cash}`;
    return { isNew: false, problem: `${why}. صحّحوا التسليم، ثم اتفقوا مع التاجر على المبلغ` };
  }
  if (isOther && !isOpen) {
    const why = `قالت من قبل ${formatMoney(before)}، وتقول الآن ${formatMoney(amount)}`;
    return { isNew: false, problem: `${why}، ومالها حُسم أو سُوّي. راجعوه معها` };
  }
  return { isNew: isOther, problem: null };
}

const hasPart = (tx: Tx, { id }: ShipmentRow): Promise<boolean> =>
  elevated(
    tx,
    async () =>
      (await tx.$count(
        shipments,
        and(eq(shipments.splitFromId, id), ne(shipments.status, "cancelled")),
      )) > 0,
  );
