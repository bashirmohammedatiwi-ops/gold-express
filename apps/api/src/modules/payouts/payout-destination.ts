/** إلى من يخرج مال التاجر، ومتى يُسمح بخروجه. ما سجله صاحب الحساب لا يغيّره من يدفع */
import { formatDateTime, memberCan, type PayoutMethod } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

/** إذا غيّر جهة المال أو رقم الحساب من سرق هاتفه، يبقى لصاحبه يوم لينتبه */
const HOLD_HOURS = 24;
export const heldFromNow = () => new Date(Date.now() + HOLD_HOURS * 3_600_000);

type Payee = { merchantId: number };

/** من يستلم، ومتى يُسمح بخروج المال. يقرؤه من لا يرى ملف التاجر كله */
export const destinationOf = (tx: Tx, merchantId: number) =>
  elevated(tx, async () => {
    const { heldUntil, ...rest } = onlyRow(
      await tx
        .select({
          method: merchants.payoutMethod,
          receivers: merchants.payoutReceivers,
          heldUntil: merchants.payoutsHeldUntil,
        })
        .from(merchants)
        .where(eq(merchants.id, merchantId)),
    );
    const isHeld = heldUntil !== null && heldUntil > new Date();
    return { ...rest, heldUntil: isHeld ? heldUntil.toISOString() : null };
  });

/** الموظف يطلب المال لمن سجله صاحب الحساب وبطريقته. صاحب الحساب وحده يطلبه بلا تسجيل */
export async function assertMayAsk(tx: Tx, member: Member, method: PayoutMethod): Promise<void> {
  if (memberCan(member, "account.own")) return;
  const registered = await destinationOf(tx, member.merchantId);
  if (registered.receivers.length === 0) {
    throw new AppError(
      409,
      "destination_missing",
      "لم يسجل صاحب الحساب من يستلم المال. اطلب منه أن يسجله أولاً",
    );
  }
  if (method !== registered.method) {
    throw invalidField("method", "طريقة الاستلام يغيرها صاحب الحساب وحده");
  }
}

/** من لم يسجل أحداً يُكتب اسم من استلم كما في هويته */
export function assertRegistered(receivers: readonly string[], receiverName: string): void {
  if (receivers.length > 0 && !receivers.includes(receiverName)) {
    throw invalidField("receiverName", `سجل التاجر من يستلم: ${receivers.join("، ")}`);
  }
}

/** قبل أن يخرج النقد من الصندوق */
export async function assertMayLeave(tx: Tx, payee: Payee, receiverName?: string): Promise<void> {
  const { heldUntil, receivers } = await destinationOf(tx, payee.merchantId);
  if (heldUntil) {
    throw new AppError(
      409,
      "destination_new",
      `غيّر التاجر جهة الاستلام أو رقم حسابه، فلا يخرج مال قبل ${formatDateTime(heldUntil)}`,
    );
  }
  if (receiverName !== undefined) assertRegistered(receivers, receiverName);
}
