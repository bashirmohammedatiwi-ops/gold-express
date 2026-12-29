/** أين يعمل الشخص، ومن هو عند تاجره الآن */
import { INVITE_HOURS, type MemberPower, memberCan } from "@dahab/shared";
import { and, asc, eq, gt, inArray, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantMemberStores, merchantMembers, merchants, stores } from "../../db/schema/index.ts";
import type { Member, SignedMember } from "../../lib/member.ts";
import { ownerOf } from "./owner-account.ts";

export type MemberRow = typeof merchantMembers.$inferSelect;

export const inviteEnd = () => new Date(Date.now() + INVITE_HOURS * 3_600_000);

/** يعمل الآن: قبل الدعوة ولم يُوقف */
export const IS_WORKING = and(
  isNotNull(merchantMembers.joinedAt),
  isNull(merchantMembers.stoppedAt),
);
/** موظف يعمل، أو مفتاح ربط لم يُوقف: لا دعوة له ولا هاتف */
export const IS_WORKER = or(
  IS_WORKING,
  and(isNull(merchantMembers.phone), isNull(merchantMembers.stoppedAt)),
);
/** دعوة تنتظر جوابه. حساب الصاحب يُفعَّل بلا مهلة، فقد سجلناه نحن */
export const IS_INVITED = and(
  isNull(merchantMembers.joinedAt),
  isNull(merchantMembers.stoppedAt),
  sql`(${merchantMembers.job} = 'owner' or ${gt(merchantMembers.inviteEndsAt, sql`now()`)})`,
);

export const placesOf = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({
      memberId: merchantMembers.id,
      merchantName: merchants.name,
      job: merchantMembers.job,
      endsAt: merchantMembers.inviteEndsAt,
    })
    .from(merchantMembers)
    .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
    .where(where)
    .orderBy(asc(merchants.name));

export async function storesOfMembers(
  tx: Tx,
  memberIds: readonly number[],
): Promise<Map<number, { id: number; name: string }[]>> {
  const found = new Map<number, { id: number; name: string }[]>();
  if (memberIds.length === 0) return found;
  const rows = await tx
    .select({ memberId: merchantMemberStores.memberId, id: stores.id, name: stores.name })
    .from(merchantMemberStores)
    .innerJoin(stores, eq(stores.id, merchantMemberStores.storeId))
    .where(inArray(merchantMemberStores.memberId, [...memberIds]))
    .orderBy(asc(stores.name));
  for (const { memberId, ...store } of rows) {
    found.set(memberId, [...(found.get(memberId) ?? []), store]);
  }
  return found;
}

/** من صفه في فريق التاجر. phone منفصل، لأن المفتاح بلا هاتف */
export async function memberFrom(
  tx: Tx,
  { member, merchant }: { member: MemberRow; merchant: typeof merchants.$inferSelect },
  phone: string,
): Promise<Member> {
  return {
    id: member.id,
    fullName: member.fullName,
    phone,
    merchantId: merchant.id,
    merchantName: merchant.name,
    branchId: merchant.branchId,
    isMerchantActive: merchant.isActive,
    isHeld: merchant.ownerHeldAt !== null,
    job: member.job,
    powers: member.powers,
    allStores: member.allStores,
    storeIds: ((await storesOfMembers(tx, [member.id])).get(member.id) ?? []).map(({ id }) => id),
    onlyOwn: member.onlyOwn,
    governorates: member.governorates,
    discountPerShipment: member.discountPerShipment,
    discountPerDay: member.discountPerDay,
  };
}

async function workerRow(tx: Tx, id: number) {
  const [row] = await tx
    .select({ member: merchantMembers, merchant: merchants })
    .from(merchantMembers)
    .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
    .where(and(eq(merchantMembers.id, id), IS_WORKER));
  return row;
}

/** موظف أو مفتاح ربط، كما هو الآن. الهاتف للمفتاح هاتف صاحب الحساب. null إذا لم يعد يعمل هناك */
export async function loadWorker(tx: Tx, id: number): Promise<Member | null> {
  const row = await workerRow(tx, id);
  if (!row) return null;
  const phone = row.member.phone ?? (await ownerOf(tx, row.merchant.id)).phone;
  return memberFrom(tx, row, phone);
}

/** من له حساب يدخل به. المفتاح لا يدخل، فهو null هنا */
export async function loadMember(tx: Tx, id: number): Promise<SignedMember | null> {
  const row = await workerRow(tx, id);
  if (!row) return null;
  const { personId, phone } = row.member;
  if (personId === null || phone === null) return null;
  return { ...(await memberFrom(tx, row, phone)), personId };
}

/** كما هو الآن في القاعدة. طلبه قد يصل بعد أن أُوقف أو أُغلقت عنه الصلاحية */
export const stillCan = (tx: Tx, memberId: number, power: MemberPower): Promise<boolean> =>
  elevated(tx, async () => {
    const now = await loadWorker(tx, memberId);
    return now !== null && memberCan(now, power);
  });
