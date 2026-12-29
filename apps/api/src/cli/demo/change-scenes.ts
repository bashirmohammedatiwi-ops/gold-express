/** تغييرات من كل حال: تنتظر المخزن، وتنتظر المندوب، وتعذرت، وأُكدت */
import type { ChangeAnswerBody, ChangeBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { merchantMembers, shipmentChanges, shipments } from "../../db/schema/index.ts";
import { ChangeWriter } from "../../modules/changes/change-writer.ts";
import { ChangesService } from "../../modules/changes/changes.service.ts";
import { followCustody } from "../../modules/changes/follow-custody.ts";
import { followShipments } from "../../modules/follow-ups/follow-up-file.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels, Sender } from "./parcels.ts";

type Asked = Pick<ChangeBody, "kind" | "value" | "asker">;
const IN_STORE: [Asked, ChangeAnswerBody?][] = [
  [{ kind: "address", value: "قرب جامع الكوفة، الدار الخامسة، باب أسود", asker: "merchant" }],
  [{ kind: "phone2", value: "07811234567", asker: "customer" }],
  [
    { kind: "address", value: "سوق الصفارين، محل 12", asker: "merchant" },
    { trouble: "unclear", note: "المحل مغلق منذ شهر" },
  ],
  [
    { kind: "note", value: "اتصل قبل الوصول بنصف ساعة", asker: "merchant" },
    { trouble: null, note: null },
  ],
];
const WITH_COURIER: [Asked, ChangeAnswerBody?][] = [
  [{ kind: "note", value: "اتركها عند الحارس إذا لم يفتح أحد", asker: "customer" }],
  [{ kind: "address", value: "شارع المدينة، عمارة النور، الطابق الثاني", asker: "merchant" }],
];

export async function addChangeScenes(
  db: Db,
  { people }: DemoCompany,
  parcels: DemoParcels,
  /** تاجر يستعمل صاحبه التطبيق */
  mine: Sender,
): Promise<void> {
  const events = demoEvents();
  events.onShipment(followShipments);
  events.onShipment(followCustody);
  const operations = new OperationsService(db, events);
  const writer = new ChangeWriter(events, operations);
  const changes = new ChangesService(db, operations, writer);
  const support = actorFrom(people.najafSupport);
  const manager = actorFrom(people.najafManager);
  const waiting: [string[], typeof IN_STORE][] = [
    [await parcels.stored(IN_STORE.length), IN_STORE],
    [await parcels.out(WITH_COURIER.length), WITH_COURIER],
  ];
  for (const [numbers, scenes] of waiting) {
    for (const [index, [asked, answer]] of scenes.entries()) {
      const number = numbers[index];
      if (!number) throw new Error("no shipment for a demo change");
      const requestId = crypto.randomUUID();
      const body = { ...asked, requestId, reason: null } as ChangeBody;
      await changes.ask(support, number, body);
      if (!answer) continue;
      const id = await db.asSystem((tx) => idOf(tx, requestId));
      await changes.answer(manager, id, answer);
    }
  }
  const [ours = ""] = await parcels.stored(1, mine);
  await addAskedByOwner(db, writer, ours);
}

/** طلبه صاحب الحساب من تطبيقه، وينتظر قرار المتابعة. بلا تذكرته، فلتذاكر العرض ترتيبها */
const addAskedByOwner = (db: Db, writer: ChangeWriter, number: string): Promise<void> =>
  db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ row: shipments, owner: merchantMembers })
      .from(shipments)
      .innerJoin(merchantMembers, eq(merchantMembers.merchantId, shipments.merchantId))
      .where(and(eq(shipments.number, number), eq(merchantMembers.job, "owner")));
    if (!found) throw new Error("no stored shipment of a merchant who uses the app");
    const { row, owner } = found;
    await writer.record(tx, { member: owner }, row, {
      ...{ requestId: crypto.randomUUID(), kind: "cancel", asker: "merchant" },
      ...{ value: null, before: null, reason: "الزبون اشترى من مكان آخر" },
    });
  });

const idOf = async (tx: Tx, requestId: string) => {
  const [row] = await tx
    .select({ id: shipmentChanges.id })
    .from(shipmentChanges)
    .where(eq(shipmentChanges.requestId, requestId));
  if (!row) throw new Error("the demo change was not saved");
  return row.id;
};
