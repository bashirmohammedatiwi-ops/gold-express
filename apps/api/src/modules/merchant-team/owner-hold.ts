/** حساب صاحب التاجر الموقوف: كلمة مؤقتة تفتحه، فلا يخرج ماله حتى نتأكد من هو */
import { and, eq, inArray, isNull, ne, type SQL } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { merchantActivations, merchantMembers, merchants } from "../../db/schema/index.ts";
import { endMemberSessions } from "./member-sessions.ts";
import { lockOut } from "./temporary-password.ts";

type Activation = Pick<typeof merchantActivations.$inferSelect, "merchantId" | "phone">;

export const contractOf = async (tx: Tx, merchantId: number) =>
  onlyRow(
    await tx
      .select({ contractPhone: merchants.phone, isActive: merchants.isActive })
      .from(merchants)
      .where(eq(merchants.id, merchantId)),
  );

export const ownedBy = (tx: Tx, phone: string) =>
  tx
    .select({ id: merchantMembers.merchantId })
    .from(merchantMembers)
    .where(and(eq(merchantMembers.phone, phone), eq(merchantMembers.job, "owner")));

/** كل حساب يملكه هذا الرقم يقف معه: كلمته الجديدة تفتحها كلها */
export const hold = (tx: Tx, phone: string) =>
  tx
    .update(merchants)
    .set({ ownerHeldAt: new Date() })
    .where(inArray(merchants.id, ownedBy(tx, phone)));

/** كل حساب رقم عقده هو الرقم الذي تأكدنا منه */
export const release = (tx: Tx, phone: string) =>
  tx
    .update(merchants)
    .set({ ownerHeldAt: null })
    .where(and(eq(merchants.phone, phone), inArray(merchants.id, ownedBy(tx, phone))));

/** يرجع إلى رقم عقده، ومن دخل بالكلمة المؤقتة يخرج. ويبقى موقوفاً حتى يثبت نفسه */
export async function undoActivation(tx: Tx, { merchantId, phone }: Activation): Promise<void> {
  const { contractPhone } = await contractOf(tx, merchantId);
  await moveOwner(tx, merchantId, contractPhone);
  await lockOut(tx, phone);
}

export async function closeActivations(tx: Tx, where: SQL | undefined, note: string) {
  const closed = await tx
    .update(merchantActivations)
    .set({ isApproved: false, note, decidedAt: new Date() })
    .where(and(isNull(merchantActivations.decidedAt), where))
    .returning();
  for (const one of closed) await undoActivation(tx, one);
}

/** رمز وصل رقم العقد يثبت ما تثبته المكالمة، فيُفتح من بقي موقوفاً يوم تعمل الرسائل */
export async function releaseProven(tx: Tx, phone: string): Promise<void> {
  const isHis = eq(merchantActivations.contractPhone, phone);
  await closeActivations(tx, isHis, "أثبت صاحب الرقم نفسه برسالة");
  await release(tx, phone);
}

export async function moveOwner(tx: Tx, merchantId: number, phone: string): Promise<void> {
  const moved = await tx
    .update(merchantMembers)
    .set({ phone, personId: null, joinedAt: null })
    .where(
      and(
        eq(merchantMembers.merchantId, merchantId),
        eq(merchantMembers.job, "owner"),
        ne(merchantMembers.phone, phone),
      ),
    )
    .returning({ id: merchantMembers.id });
  for (const { id } of moved) await endMemberSessions(tx, id);
}
