/** إلى من يخرج مال التاجر، ومتى يُسمح بخروجه. ما سجله صاحب الحساب لا يغيّره من يدفع */
import { formatDateTime, memberCan, type PayoutMethod } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, payeeRequests } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

/** إذا غيّر جهة المال أو رقم الحساب من سرق هاتفه، يبقى لصاحبه يوم لينتبه */
const HOLD_HOURS = 24;
export const heldFromNow = () => new Date(Date.now() + HOLD_HOURS * 3_600_000);

type Payee = { merchantId: number };

/** من يستلم، ومتى يُسمح بخروج المال، وما ينتظر الإدارة العامة. يقرؤه من لا يرى ملف التاجر كله */
export const destinationOf = (tx: Tx, merchantId: number) =>
  elevated(tx, async () => {
    const { heldUntil, ownerHeldAt, ...rest } = onlyRow(
      await tx
        .select({
          method: merchants.payoutMethod,
          receivers: merchants.payoutReceivers,
          heldUntil: merchants.payoutsHeldUntil,
          ownerHeldAt: merchants.ownerHeldAt,
        })
        .from(merchants)
        .where(eq(merchants.id, merchantId)),
    );
    const [waiting] = await tx
      .select({ method: payeeRequests.method, receivers: payeeRequests.receivers })
      .from(payeeRequests)
      .where(and(eq(payeeRequests.merchantId, merchantId), isNull(payeeRequests.decidedAt)));
    const isHeld = heldUntil !== null && heldUntil > new Date();
    return {
      ...{ ...rest, waiting: waiting ?? null, isOwnerHeld: ownerHeldAt !== null },
      heldUntil: isHeld ? heldUntil.toISOString() : null,
    };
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
  const { heldUntil, receivers, waiting, isOwnerHeld } = await destinationOf(tx, payee.merchantId);
  if (isOwnerHeld) {
    throw new AppError(
      409,
      "owner_held",
      "أُعيد تفعيل حساب التاجر، فلا يخرج ماله قبل أن توافق عليه الإدارة العامة",
    );
  }
  if (waiting) {
    throw new AppError(
      409,
      "payee_waiting",
      "غيّر التاجر من يستلم ماله، وننتظر أن تتصل به الإدارة العامة",
    );
  }
  if (heldUntil) {
    throw new AppError(
      409,
      "destination_new",
      `غيّر التاجر جهة الاستلام أو رقم حسابه، فلا يخرج مال قبل ${formatDateTime(heldUntil)}`,
    );
  }
  if (receiverName !== undefined) assertRegistered(receivers, receiverName);
}
