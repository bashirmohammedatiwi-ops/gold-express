/** صاحب الحساب: يولد مع التاجر عندنا، ويفعّله هو برمز على هاتفه */
import { OPTIONAL_POWERS } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantMembers } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

interface Account {
  id: number;
  name: string;
  phone: string;
}

export const openOwnerAccount = (tx: Tx, { id, name, phone }: Account) =>
  elevated(tx, () =>
    tx.insert(merchantMembers).values({
      merchantId: id,
      fullName: name,
      phone,
      job: "owner",
      powers: [...OPTIONAL_POWERS],
      allStores: true,
      discountPerShipment: 0,
      discountPerDay: 0,
    }),
  );

/** بعد أن يفعّل حسابه، من يغيّر رقمه من عندنا يستولي عليه */
export const moveOwnerPhone = (tx: Tx, { id, phone }: Omit<Account, "name">): Promise<void> =>
  elevated(tx, async () => {
    const isOwner = and(eq(merchantMembers.merchantId, id), eq(merchantMembers.job, "owner"));
    const [owner] = await tx.select().from(merchantMembers).where(isOwner).for("update");
    if (!owner || owner.phone === phone) return;
    if (owner.joinedAt) {
      throw new AppError(
        409,
        "owner_phone",
        "فعّل التاجر حسابه بهذا الرقم، فلا يغيّره غيره. يغيّره هو من التطبيق",
      );
    }
    await tx.update(merchantMembers).set({ phone }).where(isOwner);
  });
