/** مندوب خرج المخزن قائمته ولم يوافق عليها بعد، ليُجرَّب به تطبيقه من أول اليوم */
import { pickupTimes, shipmentCreateBody } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { Events } from "../../lib/events.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { followDays } from "../../modules/courier-days/courier-days.service.ts";
import { PickupsService } from "../../modules/handovers/pickups.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { ShipmentWriter } from "../../modules/shipments/shipment-writer.service.ts";
import { actorFrom, META } from "./actors.ts";
import { addDemoUser, type DemoCompany } from "./company.ts";

const PHONE = "07700000011";
/** فيها ما يحتاج صورة لأنه بلا نقد، وما يحتاج رمز الزبون لأنه غالٍ */
const LIST: [name: string, area: string, address: string, amount: number][] = [
  ["زهراء محمد", "المركز", "قرب جامع السلام، باب أزرق", 50_000],
  ["مروة كريم", "المركز", "خلف المدرسة", 25_000],
  ["رسل عباس", "المركز", "شارع الأطباء", 0],
  ["حيدر جواد", "المركز", "قرب المستوصف", 45_000],
  ["مصطفى عادل", "حي الجامعة", "مقابل الصيدلية", 1_250_000],
  ["آية قاسم", "حي الجامعة", "قرب الملعب", 22_000],
  ["سجاد ماجد", "حي الجامعة", "الفرع الأول", 47_000],
  ["تبارك علي", "حي الجامعة", "خلف السوق", 30_000],
];
/** جهّزها تاجر آخر وطلب مندوباً، والطلب عنده */
const READY: [name: string, amount: number][] = [
  ["نبأ حسن", 35_000],
  ["علي رعد", 28_000],
  ["شهد باسم", 61_000],
];

interface Merchants {
  /** صاحب القائمة التي معه */
  delivering: number;
  asking: number;
}

export async function addCourierScene(
  db: Db,
  { people, najaf }: DemoCompany,
  { delivering, asking }: Merchants,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  const { courier, areaIds } = await db.asSystem(async (tx) => {
    const courier = await addDemoUser(tx, {
      ...{ fullName: "حسين كاظم الجبوري", phone: PHONE, role: "courier" },
      ...{ scope: "branch", branchId: najaf.id, passwordHash },
    });
    const names = LIST.map(([, area]) => area);
    const found = await tx
      .select({ id: areas.id, name: areas.name })
      .from(areas)
      .where(and(eq(areas.governorate, "najaf"), inArray(areas.name, names)));
    return { courier, areaIds: new Map(found.map(({ id, name }) => [name, id])) };
  });
  const events = new Events();
  // أول مسح يفتح يومه
  events.onShipment(followDays);
  const writer = new ShipmentWriter(db, events);
  const operations = new OperationsService(db, events);
  const manager = actorFrom(people.najafManager);
  const create = async (
    merchantId: number,
    [recipientName, area, address, codAmount]: (typeof LIST)[number],
    phone: string,
  ) =>
    writer.create(
      manager,
      shipmentCreateBody.parse({
        ...{ requestId: crypto.randomUUID(), merchantId, governorate: "najaf" },
        ...{ areaId: areaIds.get(area), recipientName, address, codAmount },
        ...{ recipientPhone: phone, recipientPhone2: null, reference: null },
        ...{ storeId: null, pieces: 1, description: "ملابس", notes: null, allowOpen: true },
        declaredValue: codAmount === 0 ? 40_000 : null,
      }),
    );
  // تُنشأ له ولا تُؤخذ من المخزن، فما فيه عدده من ساعة التشغيل
  for (const [index, line] of LIST.entries()) {
    const { number } = await create(delivering, line, `0770555040${index}`);
    for (const operation of ["warehouse_in", "go_out"] as const) {
      const requestId = crypto.randomUUID();
      const courierId = operation === "go_out" ? courier.id : undefined;
      await operations.perform(manager, number, { requestId, operation, courierId });
    }
  }
  for (const [index, [name, amount]] of READY.entries()) {
    await create(asking, [name, "المركز", "قرب السوق", amount], `0770555041${index}`);
  }
  await askForPickup(db, manager, najaf.id, asking, courier.id);
}

async function askForPickup(
  db: Db,
  manager: Actor,
  branchId: number,
  merchantId: number,
  courierId: string,
): Promise<void> {
  const { calendar } = await db.asSystem((tx) => workplaceOf(tx, branchId));
  const [time] = pickupTimes(new Date(), { calendar });
  if (!time) throw new Error("no time for the demo pickup");
  const pickups = new PickupsService(db);
  const requestId = crypto.randomUUID();
  const asked = { requestId, merchantId, storeId: null, note: "الباب الخلفي" };
  const { id } = await pickups.askFor(manager, { ...asked, ...time }, META);
  await pickups.assign(manager, id, courierId);
}
