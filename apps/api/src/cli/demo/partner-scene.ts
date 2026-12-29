/**
 * منصة شريكة: فتح نظامها حسابي تاجرين يستلم مالهما، وتنتظر موافقة تاجر له حساب عندنا.
 * لتاجريها طلبات في الطريق وطلبات وصلت، فلها منها عمولة: بعضها وصل نقده وبعضها مع المندوب
 */
import { apiMerchantBody, notesOf } from "@dahab/shared";
import { eq, inArray } from "drizzle-orm";
import { type Db, onlyRow } from "../../db/client.ts";
import { merchantMembers, merchants, stores } from "../../db/schema/index.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { balance } from "../../lib/ledger.ts";
import { ClosingsService } from "../../modules/cash/closings.service.ts";
import { CourierDaysService } from "../../modules/courier-days/courier-days.service.ts";
import { openOwnerAccount } from "../../modules/merchant-team/owner-account.ts";
import { memberFrom } from "../../modules/merchant-team/places.ts";
import { CommissionsService } from "../../modules/partners/commissions.service.ts";
import { PartnerLinks } from "../../modules/partners/partner-links.ts";
import { PartnersService } from "../../modules/partners/partners.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import { addDemoUser, type DemoCompany, type DemoUser } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels, Sender } from "./parcels.ts";

const PLATFORM = { name: "منصة سوق دجلة", phone: "07829000003" };
const OPENED = [
  { reference: "SD-1041", name: "عطور الياسمين", phone: "07829000004" },
  { reference: "SD-1042", name: "مفروشات الرافدين", phone: "07829000005" },
];

export async function addPartnerScene(
  db: Db,
  company: DemoCompany,
  parcels: DemoParcels,
  /** له حساب عندنا قبلها، فتسأله المنصة */
  asked: { name: string; phone: string },
  password: string,
): Promise<void> {
  const { people, najaf } = company;
  const member = await db.asSystem(async (tx) => {
    const merchant = onlyRow(
      await tx
        .insert(merchants)
        .values({ ...PLATFORM, branchId: najaf.id })
        .returning(),
    );
    await openOwnerAccount(tx, merchant);
    const isHere = eq(merchantMembers.merchantId, merchant.id);
    const owner = onlyRow(await tx.select().from(merchantMembers).where(isHere));
    return memberFrom(tx, { member: owner, merchant }, PLATFORM.phone);
  });
  const admin = actorFrom(people.admin);
  const agreed = { pays: "partner", requestsPerMinute: 600, isActive: true } as const;
  await new PartnersService(db, true).save(admin, member.merchantId, agreed, META);
  const passwordHash = await hashPassword(password);
  const { second, courier } = await db.asSystem(async (tx) => ({
    /** ما تعدّه الإدارة لا يوافق عليه من أعدّه */
    second: await addDemoUser(tx, {
      ...{ fullName: "ميساء طارق الجنابي", phone: "07700000016", role: "hq_admin" },
      ...{ scope: "company", passwordHash },
    }),
    courier: await addDemoUser(tx, {
      ...{ fullName: "سيف كاظم الموسوي", phone: "07790009003", role: "courier" },
      ...{ scope: "branch", branchId: najaf.id, passwordHash },
    }),
  }));
  const commissions = new CommissionsService(db);
  await commissions.propose(
    actorFrom(second),
    member.merchantId,
    { way: "percent", value: 10, startsAt: null, reason: "اتفاق مكتوب مع المنصة" },
    META,
  );
  const { items } = await commissions.list(admin, member.merchantId);
  await commissions.decide(
    admin,
    { id: member.merchantId, commissionId: items[0]?.id ?? 0 },
    { approve: true, note: null },
    META,
  );
  const links = new PartnerLinks(db);
  const { name, phone } = asked;
  for (const merchant of [...OPENED, { reference: "SD-1043", name, phone }]) {
    const place = { province: "النجف", area: "المركز", address: "شارع السوق" };
    await links.add(member, apiMerchantBody.parse({ ...merchant, ...place }), META);
  }
  await addOrders(db, parcels, courier, people);
}

/** أول ما وصل عُدّ نقده في الصندوق بعد أن أنهى مندوبه يومه. وما بعده مع مندوب المشاهد */
async function addOrders(
  db: Db,
  parcels: DemoParcels,
  courier: DemoUser,
  { najafManager, najafCashier }: DemoCompany["people"],
): Promise<void> {
  const phones = OPENED.map(({ phone }) => phone);
  const shops = await db.asSystem((tx) =>
    tx
      .select({ merchantId: merchants.id, storeId: stores.id })
      .from(merchants)
      .innerJoin(stores, eq(stores.merchantId, merchants.id))
      .where(inArray(merchants.phone, phones))
      .orderBy(merchants.id),
  );
  const deliver = async (shop: Sender, count: number, by: DemoUser) => {
    for (const number of await parcels.stored(count, shop)) {
      await parcels.sendOut(number, by);
      await parcels.deliver(number, by);
    }
  };
  for (const shop of shops) await deliver(shop, 3, courier);
  const days = new CourierDaysService(db, new OperationsService(db, demoEvents()));
  await days.close(actorFrom(najafManager), courier.id, { note: null, kept: 0 }, META);
  const cash = await db.asSystem(async (tx) => {
    const owner = { userId: courier.id };
    return (
      (await balance(tx, "courier_cash", owner)) - (await balance(tx, "courier_commission", owner))
    );
  });
  await new ClosingsService(db).count(
    actorFrom(najafCashier),
    courier.id,
    { notes: notesOf(cash) },
    META,
  );
  for (const shop of shops) {
    await deliver(shop, 1, parcels.courier);
    await parcels.stored(2, shop);
    await parcels.out(1, shop);
  }
}
