/** مندوب خرج المخزن قائمته ولم يوافق عليها بعد، ليُجرَّب به تطبيقه من أول اليوم */
import { pickupTimes } from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { PickupsService } from "../../modules/handovers/pickups.service.ts";
import { actorFrom, META } from "./actors.ts";
import { addDemoUser, type DemoCompany } from "./company.ts";
import type { DemoParcels, ParcelLine } from "./parcels.ts";

const PHONE = "07700000011";
/** فيها ما يحتاج صورة لأنه بلا نقد، وما يحتاج رمز الزبون لأنه غالٍ */
const LIST: Omit<ParcelLine, "phone">[] = [
  { name: "زهراء محمد", area: "المركز", address: "قرب جامع السلام، باب أزرق", amount: 50_000 },
  { name: "مروة كريم", area: "المركز", address: "خلف المدرسة", amount: 25_000 },
  { name: "رسل عباس", area: "المركز", address: "شارع الأطباء", amount: 0 },
  { name: "حيدر جواد", area: "المركز", address: "قرب المستوصف", amount: 45_000 },
  { name: "مصطفى عادل", area: "حي الجامعة", address: "مقابل الصيدلية", amount: 1_250_000 },
  { name: "آية قاسم", area: "حي الجامعة", address: "قرب الملعب", amount: 22_000 },
  { name: "سجاد ماجد", area: "حي الجامعة", address: "الفرع الأول", amount: 47_000 },
  { name: "تبارك علي", area: "حي الجامعة", address: "خلف السوق", amount: 30_000 },
];
/** قائمة قصيرة لمندوب آخر، ليُجرَّب بها إقفال اليوم في أي ساعة */
const SHORT_LIST: Omit<ParcelLine, "phone">[] = [
  { name: "هبة صادق", area: "المركز", address: "قرب المكتبة", amount: 32_000 },
  { name: "ليث نعمة", area: "حي الجامعة", address: "خلف المدرسة", amount: 54_000 },
];
/** جهّزها تاجر يتصل بنا وطلب مندوباً، والطلب عنده. والأخيرة لا تُؤخذ بلا موافقة المدير */
const READY: Pick<ParcelLine, "name" | "amount">[] = [
  { name: "نبأ حسن", amount: 35_000 },
  { name: "علي رعد", amount: 28_000 },
  { name: "شهد باسم", amount: 61_000 },
  { name: "زينب وسام", amount: 1_350_000 },
];

export async function addCourierScene(
  db: Db,
  { people, najaf }: DemoCompany,
  parcels: DemoParcels,
  /** صاحب القائمة التي معه */
  delivering: number,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  const { courier, closing, asking } = await db.asSystem(async (tx) => {
    const courier = await addDemoUser(tx, {
      ...{ fullName: "حسين كاظم الجبوري", phone: PHONE, role: "courier" },
      ...{ scope: "branch", branchId: najaf.id, passwordHash },
    });
    const closing = await addDemoUser(tx, {
      ...{ fullName: "ميثم رزاق الحسناوي", phone: "07790009002", role: "courier" },
      ...{ scope: "branch", branchId: najaf.id, passwordHash },
    });
    const [asking] = await tx
      .insert(merchants)
      .values({ name: "خياطة الكوفة", phone: "07829000001", branchId: najaf.id, allowOpen: true })
      .returning();
    if (!asking) throw new Error("no merchant for the demo pickup");
    return { courier, closing, asking: asking.id };
  });
  const lines = [
    ...LIST.map((line) => ({ line, holder: courier })),
    ...SHORT_LIST.map((line) => ({ line, holder: closing })),
  ];
  for (const [index, { line, holder }] of lines.entries()) {
    const phone = `077055504${String(index).padStart(2, "0")}`;
    const number = await parcels.create(
      { merchantId: delivering, storeId: null },
      { ...line, phone },
    );
    await parcels.bringIn(number);
    await parcels.sendOut(number, holder);
  }
  for (const [index, ready] of READY.entries()) {
    const phone = `0770555041${index}`;
    const line = { ...ready, phone, area: "المركز", address: "قرب السوق" };
    await parcels.create({ merchantId: asking, storeId: null }, line);
  }
  const manager = actorFrom(people.najafManager);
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
