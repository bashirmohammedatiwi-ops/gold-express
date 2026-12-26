/** مندوب خرج المخزن قائمته ولم يوافق عليها بعد، ليُجرَّب به تطبيقه من أول اليوم */
import { and, asc, eq, isNull, ne, notExists } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { cases, shipmentChanges, shipments } from "../../db/schema/index.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { Events } from "../../lib/events.ts";
import { followDays } from "../../modules/courier-days/courier-days.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import { addDemoUser, type DemoCompany } from "./company.ts";

const PHONE = "07700000011";
/** فيها ما يحتاج صورة لأنه بلا نقد، وما يحتاج رمز الزبون لأنه غالٍ */
const LIST: [name: string, address: string, amount: number][] = [
  ["زهراء محمد", "قرب جامع السلام، باب أزرق", 50_000],
  ["مروة كريم", "خلف المدرسة", 25_000],
  ["رسل عباس", "شارع الأطباء", 0],
  ["حيدر جواد", "قرب المستوصف", 45_000],
  ["مصطفى عادل", "مقابل الصيدلية", 1_250_000],
  ["آية قاسم", "قرب الملعب", 22_000],
  ["سجاد ماجد", "الفرع الأول", 47_000],
  ["تبارك علي", "خلف السوق", 30_000],
];

export async function addCourierScene(
  db: Db,
  { people, najaf }: DemoCompany,
  /** شحناته في اختبارات تطبيق التاجر */
  usedMerchantId: number,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  const { courier, numbers } = await db.asSystem(async (tx) => {
    const courier = await addDemoUser(tx, {
      ...{ fullName: "حسين كاظم الجبوري", phone: PHONE, role: "courier" },
      ...{ scope: "branch", branchId: najaf.id, passwordHash },
    });
    const stored = await tx
      .select({ id: shipments.id, number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.status, "at_warehouse"),
          eq(shipments.direction, "forward"),
          eq(shipments.currentBranchId, najaf.id),
          eq(shipments.destinationBranchId, najaf.id),
          ne(shipments.merchantId, usedMerchantId),
          eq(shipments.attempts, 0),
          isNull(shipments.postponedTo),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
          notExists(
            tx.select().from(shipmentChanges).where(eq(shipmentChanges.shipmentId, shipments.id)),
          ),
        ),
      )
      .orderBy(asc(shipments.areaId), asc(shipments.id))
      .limit(LIST.length);
    if (stored.length < LIST.length) throw new Error("no stored shipments for the demo courier");
    for (const [index, [recipientName, address, codAmount]] of LIST.entries()) {
      await tx
        .update(shipments)
        .set({ recipientName, address, codAmount, declaredValue: codAmount === 0 ? 40_000 : null })
        .where(eq(shipments.id, stored[index]?.id ?? 0));
    }
    return { courier, numbers: stored.map(({ number }) => number) };
  });
  const events = new Events();
  // أول مسح يفتح يومه
  events.onShipment(followDays);
  const operations = new OperationsService(db, events);
  for (const number of numbers) {
    await operations.perform(actorFrom(people.najafManager), number, {
      ...{ requestId: crypto.randomUUID(), operation: "go_out", courierId: courier.id },
    });
  }
}
