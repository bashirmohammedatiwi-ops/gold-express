/** قاعدة التاجر في فتح الطرد قبل الدفع، لشحنة لم يُكتب فيها غيرها */
import { eq } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";

export const opensBeforePaying = async (tx: Tx, merchantId: number): Promise<boolean> =>
  onlyRow(
    await tx
      .select({ allowOpen: merchants.allowOpen })
      .from(merchants)
      .where(eq(merchants.id, merchantId)),
  ).allowOpen;
