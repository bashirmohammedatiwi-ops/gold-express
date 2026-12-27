/** منصة شريكة: فتح نظامها حسابي تاجرين يستلم مالهما، وتنتظر موافقة تاجر له حساب عندنا */
import { apiMerchantBody } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, onlyRow } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import { openOwnerAccount } from "../../modules/merchant-team/owner-account.ts";
import { memberFrom } from "../../modules/merchant-team/places.ts";
import { PartnerLinks } from "../../modules/partners/partner-links.ts";
import { PartnersService } from "../../modules/partners/partners.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

const PLATFORM = { name: "منصة سوق دجلة", phone: "07829000003" };
const OPENED = [
  { reference: "SD-1041", name: "عطور الياسمين", phone: "07829000004" },
  { reference: "SD-1042", name: "مفروشات الرافدين", phone: "07829000005" },
];

export async function addPartnerScene(
  db: Db,
  { people, najaf }: DemoCompany,
  /** له حساب عندنا قبلها، فتسأله المنصة */
  asked: { name: string; phone: string },
): Promise<void> {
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
  const agreed = { pays: "partner", requestsPerMinute: 600, isActive: true } as const;
  await new PartnersService(db, true).save(
    actorFrom(people.admin),
    member.merchantId,
    agreed,
    META,
  );
  const links = new PartnerLinks(db);
  const { name, phone } = asked;
  for (const merchant of [...OPENED, { reference: "SD-1043", name, phone }]) {
    const place = { province: "النجف", area: "المركز", address: "شارع السوق" };
    await links.add(member, apiMerchantBody.parse({ ...merchant, ...place }), META);
  }
}
