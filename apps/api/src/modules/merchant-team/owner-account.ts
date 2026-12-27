/** صاحب الحساب: يولد مع التاجر عندنا، ويفعّله هو برمز على هاتفه */
import { OPTIONAL_POWERS } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

interface Account {
  /** رقم التاجر */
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

/** من يصله الرمز، ومن تُنسب إليه الموافقة به */
export async function ownerOf(
  tx: Tx,
  merchantId: number,
): Promise<Pick<Account, "name" | "phone"> & { id: number }> {
  const [owner] = await elevated(tx, () =>
    tx
      .select({
        id: merchantMembers.id,
        name: merchantMembers.fullName,
        phone: merchantMembers.phone,
      })
      .from(merchantMembers)
      .where(
        and(
          eq(merchantMembers.merchantId, merchantId),
          eq(merchantMembers.job, "owner"),
          isNull(merchantMembers.stoppedAt),
        ),
      ),
  );
  if (!owner?.phone) throw new AppError(409, "no_owner", "حساب المالك متوقف");
  return { ...owner, phone: owner.phone };
}

/** بعد أن يفعّل حسابه، من يغيّر رقمه من عندنا يستولي عليه */
export const moveOwnerPhone = (tx: Tx, { id, phone }: Omit<Account, "name">): Promise<void> =>
  elevated(tx, async () => {
    const isOwner = and(eq(merchantMembers.merchantId, id), eq(merchantMembers.job, "owner"));
    const [owner] = await tx.select().from(merchantMembers).where(isOwner).for("update");
    if (!owner || owner.phone === phone) return;
    const [held] = await tx
      .select({ since: merchants.ownerHeldAt })
      .from(merchants)
      .where(eq(merchants.id, id));
    if (held?.since) {
      throw new AppError(409, "owner_held", "ينتظر حساب التاجر التفعيل. اكتب رقمه الجديد هناك");
    }
    if (owner.joinedAt) {
      throw new AppError(
        409,
        "owner_phone",
        "فعّل التاجر حسابه بهذا الرقم، فلا يُغيَّر من هنا. يغيّره هو من التطبيق أو بتفعيل جديد في الفرع",
      );
    }
    await tx.update(merchantMembers).set({ phone }).where(isOwner);
  });
