/** بضاعة دفعنا ثمنها: بلا قرار، وقرار بيع ينتظر الإدارة، وتالفة لم تصل المخزن بعد */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { companyGoods, compensations, shipments } from "../../db/schema/index.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { CaseStepsService } from "../../modules/cases/case-steps.service.ts";
import { CompanyGoodsService } from "../../modules/company-goods/company-goods.service.ts";
import { GoodsPhotos } from "../../modules/company-goods/goods-photos.ts";
import { CompensationsService } from "../../modules/compensations/compensations.service.ts";
import { followLoss } from "../../modules/compensations/follow-loss.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels } from "./parcels.ts";
import { brokenBox } from "./photos.ts";

const MONTH = 31 * 86_400_000;

export async function addGoodsScenes(
  db: Db,
  photoStore: FileStore,
  { people }: DemoCompany,
  parcels: DemoParcels,
): Promise<void> {
  const support = actorFrom(people.najafSupport);
  const manager = actorFrom(people.najafManager);
  const admin = actorFrom(people.admin);
  const events = demoEvents();
  events.onShipment(followLoss);
  const operations = new OperationsService(db, events);
  const compensations = new CompensationsService(db, operations);
  const goods = new CompanyGoodsService(db, operations);
  const steps = new CaseStepsService(db);
  const photos = new GoodsPhotos(db, photoStore);

  /** تلفت كلها عندنا، ودخلت قيمتها مستحق تاجرها. قبل كم انتهت مدة اعتراضه */
  const paid = async (number: string, note: string, freeSince = MONTH / 2): Promise<number> => {
    const about = { courierId: null, merchantId: null, branchId: null, value: 0 };
    await steps.report(support, { kind: "damaged", number, note, ...about }, META);
    const lost = { requestId: randomUUID(), operation: "declare_lost", note } as const;
    await operations.perform(manager, number, lost);
    const claim = await claimOf(db, number);
    const agreed = { note: "الخطأ عندنا، ولا تصلح للبيع كما كانت" };
    await compensations.step(admin, claim, { step: "approve", ...agreed }, META);
    await compensations.step(support, claim, { step: "accept", ...agreed }, META);
    return db.asSystem(async (tx) => {
      const [row] = await tx
        .update(companyGoods)
        .set({ freeAt: new Date(Date.now() - freeSince) })
        .where(eq(companyGoods.compensationId, claim))
        .returning({ id: companyGoods.id });
      if (!row) throw new Error("no company goods for the demo");
      return row.id;
    });
  };
  const receive = (id: number) =>
    goods.step(manager, id, { step: "receive", note: "وصلت كاملة، والضرر كما في الصور" }, META);

  const [idle, offered, awaited] = await parcels.stored(3);
  if (!idle || !offered || !awaited) throw new Error("no parcels for the demo goods");
  await receive(await paid(idle, "وقع عليها رف المخزن، وتمزق نصف القطع.", MONTH + MONTH / 2));

  const selling = await paid(offered, "تبلل الطرد في المخزن، والملابس تحتاج غسلاً.");
  await receive(selling);
  const photo = await brokenBox("#7d8b99");
  await photos.add(manager, selling, { photo, isRecord: false }, META);
  await goods.propose(
    manager,
    selling,
    {
      ...{ action: "sell", isIntact: false, isPerishable: false },
      ...{ quotes: [18_000, 20_000, 22_000], price: 14_000 },
      note: "البقع تزول بالغسل. الأسعار من ثلاثة محلات في سوق النجف الكبير.",
    },
    META,
  );
  await paid(awaited, "دهسها إطار السيارة عند التحميل، وهي مع السائق.");
}

const claimOf = (db: Db, number: string): Promise<number> =>
  db.asSystem(async (tx) => {
    const [row] = await tx
      .select({ id: compensations.id })
      .from(compensations)
      .innerJoin(shipments, eq(shipments.id, compensations.shipmentId))
      .where(eq(shipments.number, number));
    if (!row) throw new Error("no compensation for the demo goods");
    return row.id;
  });
