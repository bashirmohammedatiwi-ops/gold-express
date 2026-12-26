/** إلى من يخرج مال التاجر، ومتى يُسمح بخروجه. ما سجله صاحب الحساب لا يغيّره من يدفع */
import { formatDateTime } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";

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

/** من لم يسجل أحداً يُكتب اسم من استلم كما في هويته */
export async function assertRegistered(
  tx: Tx,
  { merchantId }: Payee,
  receiverName: string,
): Promise<void> {
  const { receivers } = await destinationOf(tx, merchantId);
  if (receivers.length > 0 && !receivers.includes(receiverName)) {
    throw invalidField("receiverName", `سجل التاجر من يستلم: ${receivers.join("، ")}`);
  }
}

/** قبل أن يخرج النقد من الصندوق */
export async function assertMayLeave(tx: Tx, payee: Payee, receiverName?: string): Promise<void> {
  const { heldUntil } = await destinationOf(tx, payee.merchantId);
  if (heldUntil) {
    throw new AppError(
      409,
      "destination_new",
      `غيّر التاجر جهة الاستلام، فلا يخرج مال قبل ${formatDateTime(heldUntil)}`,
    );
  }
  if (receiverName !== undefined) await assertRegistered(tx, payee, receiverName);
}
