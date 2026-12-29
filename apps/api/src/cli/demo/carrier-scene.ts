/** شركتا توصيل وهميتان تعملان، وثالثة لم يكتمل إعدادها. واحدة نظامها يتصل بنا، وأخرى بلا نظام */
import {
  apiCarrierUpdatesBody,
  type CarrierLink,
  carrierUpdateBody,
  type Governorate,
} from "@dahab/shared";
import { and, eq, inArray, sum } from "drizzle-orm";
import type { Config } from "../../config.ts";
import { type Db, onlyRow } from "../../db/client.ts";
import {
  areas,
  carrierParcels,
  merchantMembers,
  merchants,
  moduleSwitches,
  shipments,
} from "../../db/schema/index.ts";
import { countCarrierDays } from "../../modules/carriers/carrier-days.ts";
import { NewsReader } from "../../modules/carriers/carrier-news.ts";
import { CarrierWorkService } from "../../modules/carriers/carrier-work.service.ts";
import { CarriersService } from "../../modules/carriers/carriers.service.ts";
import { followCarrier } from "../../modules/carriers/follow-carrier.ts";
import { TheirLink } from "../../modules/carriers/link/their-link.ts";
import { memberFrom } from "../../modules/merchant-team/places.ts";
import { MerchantsService } from "../../modules/merchants/merchants.service.ts";
import { followMoney } from "../../modules/money/shipment-money.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels } from "./parcels.ts";

const NORTH = { name: "سهم الشمال للتوصيل", phone: "07829000011", link: "theirs" } as const;
const BLUE = { name: "البرق الأزرق", phone: "07829000012", link: "manual" } as const;
const NEW = { name: "طريق الخليج", phone: "07829000013", link: "api" } as const;

/** من يفتح الشركات ويسلّمها الشحنات في هذه المشاهد */
export function carrierDesk(
  db: Db,
  config: Config,
  { people, najaf }: DemoCompany,
  parcels: DemoParcels,
) {
  const [admin, manager] = [actorFrom(people.admin), actorFrom(people.najafManager)];
  const carriers = new CarriersService(db, config, new MerchantsService(db));
  const events = demoEvents();
  events.onShipment(followMoney);
  events.onShipment(followCarrier);
  const operations = new OperationsService(db, events);
  const work = new CarrierWorkService(db, operations);

  const open = async (
    company: { name: string; phone: string; link: CarrierLink },
    governorate: Governorate,
    debtCeiling: number,
  ): Promise<number> => {
    const { id } = await carriers.create(admin, { ...company, branchId: najaf.id }, META);
    const price = { governorate, centerFee: 4000, edgeFee: 5000, returnFee: 1000, isRouted: true };
    await carriers.setPrices(admin, id, { prices: [price] }, META);
    await carriers.update(admin, id, carrierUpdateBody.parse({ debtCeiling }), META);
    await carriers.start(admin, id, META);
    return id;
  };
  const storedFor = async (governorate: Governorate, count: number): Promise<string[]> => {
    const area = await db.asSystem(async (tx) =>
      onlyRow(
        await tx
          .select({ id: areas.id })
          .from(areas)
          .where(and(eq(areas.governorate, governorate), eq(areas.isActive, true)))
          .orderBy(areas.id)
          .limit(1),
      ),
    );
    return parcels.stored(count, undefined, { governorate, areaId: area.id });
  };
  /** يمسحها ويسلّمها لمندوب الشركة */
  const hand = async (id: number, numbers: string[]): Promise<number> => {
    let batchId = 0;
    for (const code of numbers) {
      ({ batchId } = await work.scan(manager, id, { branchId: najaf.id, code }));
    }
    await work.give(manager, batchId, "كرار فاضل");
    return batchId;
  };
  /** ثم تؤكد الشركة ما وصلها منها */
  const give = async (id: number, numbers: string[], confirmed: string[]): Promise<void> => {
    const batchId = await hand(id, numbers);
    await work.confirm(manager, batchId, { numbers: confirmed, confirmedBy: "كرار فاضل" });
  };
  const news = new NewsReader(operations);
  return { ...{ db, najaf, admin, manager, carriers, work, news }, open, storedFor, hand, give };
}
export type CarrierDesk = ReturnType<typeof carrierDesk>;

export async function addCarrierScene(desk: CarrierDesk): Promise<void> {
  const { db, najaf, admin, manager, carriers, work, news, open, storedFor, give } = desk;
  await db.asSystem((tx) =>
    tx.insert(moduleSwitches).values({ module: "carriers", enabled: true }),
  );
  await carriers.create(admin, { ...NEW, branchId: najaf.id }, META);
  const toBasra = await storedFor("basra", 4);
  // حدها يكفي الأربع وحدها: ثلاث عندها، والرابعة على الرف تنتظر أن تُسلَّم لها
  const [four] = await db.asSystem((tx) =>
    tx
      .select({ worth: sum(shipments.codAmount).mapWith(Number) })
      .from(shipments)
      .where(inArray(shipments.number, toBasra)),
  );
  const blue = await open(BLUE, "basra", four?.worth ?? 0);
  const north = await open(NORTH, "nineveh", 2_000_000);
  await give(blue, toBasra.slice(0, 3), toBasra.slice(0, 3));

  const toMosul = await storedFor("nineveh", 14);
  const [silent, ...held] = toMosul.slice(0, 9);
  await give(north, toMosul.slice(0, 10), toMosul.slice(0, 9));
  await work.scan(manager, north, { branchId: najaf.id, code: toMosul[10] ?? "" });
  await db.asSystem(async (tx) => {
    const isSilent = tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(eq(shipments.number, silent ?? ""));
    await tx
      .update(carrierParcels)
      .set({ heardAt: new Date(Date.now() - 30 * 3_600_000) })
      .where(inArray(carrierParcels.shipmentId, isSilent));
  });
  await tellNews(db, north, new TheirLink(db, news), held);
  await countCarrierDays(db);
}

/** ما أرسله نظامها: تسليمات أحدها بمبلغ غير مبلغنا، وحالتان لا نعرفهما، وخبر لا يمكن أن يحدث */
async function tellNews(db: Db, id: number, link: TheirLink, numbers: string[]): Promise<void> {
  const member = await db.asSystem(async (tx) => {
    const [merchant] = await tx.select().from(merchants).where(eq(merchants.id, id));
    const [owner] = await tx
      .select()
      .from(merchantMembers)
      .where(eq(merchantMembers.merchantId, id));
    if (!merchant || !owner) throw new Error("no demo carrier");
    return memberFrom(tx, { member: owner, merchant }, NORTH.phone);
  });
  const statuses = [
    ...["delivered", "delivered", "delivered", "out"],
    ...["في الفرز", "في الفرز", "العنوان ناقص"],
  ];
  const updates = numbers.slice(0, statuses.length).map((number, index) => ({
    ...{ id: `demo-${index}`, number, status: statuses[index], at: new Date().toISOString() },
    ...{ your_number: `SH-${88_410 + index}`, ...(index === 2 && { amount: 20_000 }) },
  }));
  await link.hear(member, apiCarrierUpdatesBody.parse({ updates }).updates);
}
