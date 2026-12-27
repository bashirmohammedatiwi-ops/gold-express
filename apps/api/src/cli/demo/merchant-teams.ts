/** حسابات التجار، وفريق كامل لتاجر النجف الأول، ورقم موظف عندنا طُلب في فريق تاجر */
import {
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  type HiredJob,
  JOBS,
  KEY_WORKS,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import {
  merchantKeys,
  merchantMemberStores,
  merchantMembers,
  merchantPeople,
  phoneClashes,
} from "../../db/schema/index.ts";
import { hashPassword, newToken } from "../../lib/crypto.ts";
import { openOwnerAccount } from "../../modules/merchant-team/owner-account.ts";
import type { DemoCompany } from "./company.ts";

interface DemoMerchant {
  id: number;
  name: string;
  phone: string;
  branchId: number;
}

/** [الهاتف، الاسم، العمل، رقم المتجر أو كل المتاجر] */
const TEAM: [phone: string, name: string, job: HiredJob, store: number | null][] = [
  ["07700000021", "علي ماجد", "store_manager", 0],
  ["07700000022", "كرار عادل", "order_entry", 0],
  ["07700000023", "زينب فاضل", "packing", 0],
  ["07700000024", "رنا سالم", "accountant", null],
  ["07700000025", "سيف رائد", "customer_service", 1],
];

export async function addMerchantTeams(
  tx: Tx,
  merchants: DemoMerchant[],
  mine: DemoMerchant,
  itsStores: { id: number }[],
  { people, najaf }: DemoCompany,
  password: string,
): Promise<void> {
  for (const merchant of merchants) await openOwnerAccount(tx, merchant);

  await tx.insert(merchantMembers).values(
    TEAM.map(([phone, fullName, job, store]) => ({
      merchantId: mine.id,
      phone,
      fullName,
      job,
      powers: [...JOBS[job].optional],
      allStores: store === null,
      discountPerShipment: DISCOUNT_PER_SHIPMENT,
      discountPerDay: DISCOUNT_PER_DAY,
    })),
  );
  const members = await tx
    .select()
    .from(merchantMembers)
    .where(eq(merchantMembers.merchantId, mine.id));
  await tx.insert(merchantMemberStores).values(
    TEAM.flatMap(([phone, , , store]) => {
      const member = members.find((one) => one.phone === phone);
      const place = store === null ? undefined : itsStores[store];
      return member && place
        ? [{ memberId: member.id, storeId: place.id, merchantId: mine.id }]
        : [];
    }),
  );

  // الكل فعّل حسابه بكلمة السر نفسها
  const passwordHash = await hashPassword(password);
  await tx
    .insert(merchantPeople)
    .values(
      members.flatMap(({ phone }) =>
        phone ? [{ phone, passwordHash, phoneProvenAt: new Date() }] : [],
      ),
    );
  await tx
    .update(merchantMembers)
    .set({ personId: merchantPeople.id, joinedAt: new Date(), lastSeenAt: new Date() })
    .from(merchantPeople)
    .where(
      and(eq(merchantMembers.merchantId, mine.id), eq(merchantMembers.phone, merchantPeople.phone)),
    );

  await addStoppedKey(tx, merchants, mine);

  await tx.insert(phoneClashes).values({
    side: "merchant",
    phone: people.najafCourier.phone,
    fullName: people.najafCourier.fullName,
    merchantId: mine.id,
    branchId: najaf.id,
    askedByName: mine.name,
  });
}

/** نظام تاجر آخر في الفرع نفسه أرسل أكثر من المعتاد فتوقف مفتاحه. سره لا يعرفه أحد */
async function addStoppedKey(tx: Tx, merchants: DemoMerchant[], mine: DemoMerchant) {
  const other = merchants.find(({ id, branchId }) => id !== mine.id && branchId === mine.branchId);
  if (!other) throw new Error("demo data is incomplete");
  const { id: memberId } = onlyRow(
    await tx
      .insert(merchantMembers)
      .values({
        ...{ merchantId: other.id, job: KEY_WORKS.store.job, fullName: "مفتاح متجر الموقع" },
        ...{ powers: [...KEY_WORKS.store.powers], allStores: true },
        ...{ discountPerShipment: DISCOUNT_PER_SHIPMENT, discountPerDay: DISCOUNT_PER_DAY },
      })
      .returning({ id: merchantMembers.id }),
  );
  await tx.insert(merchantKeys).values({
    ...{ memberId, merchantId: other.id, name: "متجر الموقع", mode: "live", work: "store" },
    ...{ keyHash: newToken(), tail: "k7Qa", addresses: [] },
    ...{ lastUsedAt: new Date(), pausedAt: new Date() },
  });
}
