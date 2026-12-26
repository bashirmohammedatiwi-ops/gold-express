/** تغييرات من كل حال: تنتظر المخزن، وتنتظر المندوب، وتعذرت، وأُكدت */
import type { ChangeAnswerBody, ChangeBody } from "@dahab/shared";
import { and, asc, desc, eq, gt, isNotNull, isNull, notExists } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { cases, merchantMembers, shipmentChanges, shipments } from "../../db/schema/index.ts";
import { Events } from "../../lib/events.ts";
import { ChangeWriter } from "../../modules/changes/change-writer.ts";
import { ChangesService } from "../../modules/changes/changes.service.ts";
import { followCustody } from "../../modules/changes/follow-custody.ts";
import { followShipments } from "../../modules/follow-ups/follow-up-file.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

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

export async function addChangeScenes(db: Db, { people, najaf }: DemoCompany): Promise<void> {
  const events = new Events();
  events.onShipment(followShipments);
  events.onShipment(followCustody);
  const operations = new OperationsService(db, events);
  const writer = new ChangeWriter(events, operations);
  const changes = new ChangesService(db, operations, writer);
  const support = actorFrom(people.najafSupport);
  const manager = actorFrom(people.najafManager);
  for (const [status, scenes] of [
    ["at_warehouse", IN_STORE],
    ["out_for_delivery", WITH_COURIER],
  ] as const) {
    const numbers = await quietShipments(db, najaf.id, status, scenes.length);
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
  await addAskedByOwner(db, writer, najaf.id);
}

/** طلبه صاحب الحساب من تطبيقه، وينتظر قرار المتابعة. بلا تذكرته، فلتذاكر العرض ترتيبها */
const addAskedByOwner = (db: Db, writer: ChangeWriter, branchId: number): Promise<void> =>
  db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ row: shipments, owner: merchantMembers })
      .from(shipments)
      .innerJoin(
        merchantMembers,
        and(
          eq(merchantMembers.merchantId, shipments.merchantId),
          eq(merchantMembers.job, "owner"),
          isNotNull(merchantMembers.joinedAt),
        ),
      )
      .where(
        and(
          eq(shipments.status, "at_warehouse"),
          eq(shipments.currentBranchId, branchId),
          eq(shipments.direction, "forward"),
          isNull(shipments.returnDecidedAt),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
          notExists(
            tx.select().from(shipmentChanges).where(eq(shipmentChanges.shipmentId, shipments.id)),
          ),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(1);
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

/** لا قضية عليها، ومبلغها عادي */
const quietShipments = (
  db: Db,
  branchId: number,
  status: "at_warehouse" | "out_for_delivery",
  count: number,
): Promise<string[]> =>
  db.asSystem(async (tx) => {
    const rows = await tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.status, status),
          eq(shipments.currentBranchId, branchId),
          eq(shipments.destinationBranchId, branchId),
          eq(shipments.direction, "forward"),
          gt(shipments.codAmount, 0),
          isNull(shipments.returnDecidedAt),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
        ),
      )
      .orderBy(desc(shipments.id))
      .limit(count);
    return rows.map(({ number }) => number);
  });
