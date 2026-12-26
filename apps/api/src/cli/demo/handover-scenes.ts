/** بين التجار والفرع: طلبات تنتظر مندوباً، وعدّ عند التاجر ينتظر تأكيده، وراجع خرج إليه */
import { ownShipmentBody, pickupTimes } from "@dahab/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import {
  areas,
  merchantMemberStores,
  merchantMembers,
  pickups,
  shipments,
  stores,
  users,
} from "../../db/schema/index.ts";
import { Events } from "../../lib/events.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { addReturn, sendReturns } from "../../modules/handovers/handover-file.ts";
import { HandoversService } from "../../modules/handovers/handovers.service.ts";
import { PickupsService } from "../../modules/handovers/pickups.service.ts";
import { OwnShipmentsWriter } from "../../modules/merchant-shipments/own-shipments.writer.ts";
import { loadMember } from "../../modules/merchant-team/places.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

/** أدخلها موظف المتجر الليلة. الأولى لا يجدها المندوب، فتبقى عنده */
const TONIGHT: [name: string, phone: string, amount: number][] = [
  ["نور كاظم", "07705550301", 45_000],
  ["سجى عادل", "07705550302", 38_000],
  ["عمر فائز", "07705550303", 60_000],
  ["هبة منير", "07705550304", 27_000],
  ["زهراء عباس", "07705550305", 52_000],
  ["ليث حامد", "07705550306", 33_000],
  ["مروة جاسم", "07705550307", 0],
  ["أحمد نعيم", "07705550308", 41_000],
];
const LEFT = 2;
const RETURNED = 3;

export async function addHandoverScenes(
  db: Db,
  { people, najaf }: DemoCompany,
  /** الأول يستعمل فريقه التطبيق، والباقون يتصلون بنا */
  [mine, ...others]: number[],
): Promise<void> {
  if (mine === undefined) throw new Error("no merchant for the demo handovers");
  await addRequests(db, people, najaf.id, others.slice(-3));
  const { storeId, courier } = await db.asSystem(async (tx) => {
    const [store] = await tx
      .select({ id: stores.id })
      .from(stores)
      .where(and(eq(stores.merchantId, mine), eq(stores.branchId, najaf.id)));
    // غير الذي تُجرب به شاشة يوم المندوب
    const [last] = await tx
      .select()
      .from(users)
      .where(and(eq(users.branchId, najaf.id), eq(users.role, "courier")))
      .orderBy(desc(users.phone))
      .limit(1);
    if (!store || !last) throw new Error("no store or courier for the demo handovers");
    return { storeId: store.id, courier: actorFrom(last) };
  });
  const place = { merchantId: mine, storeId };

  const ready = await addTonight(db, place);
  const handovers = new HandoversService(db, new OperationsService(db, new Events()));
  const { id } = await handovers.startPickup(courier, place);
  for (const number of ready.slice(LEFT)) await handovers.scan(courier, id, number);
  await handovers.send(courier, id);

  const manager = actorFrom(people.najafManager);
  await db.asSystem(async (tx) => {
    const shelf = await tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.storeId, storeId), eq(shipments.status, "at_warehouse")))
      .orderBy(asc(shipments.id))
      .limit(RETURNED);
    if (shelf.length < RETURNED) throw new Error("no stored shipments for a demo return");
    for (const { id } of shelf) {
      const [row] = await tx
        .update(shipments)
        .set({ direction: "return", currentBranchId: najaf.id, returnDecidedAt: new Date() })
        .where(eq(shipments.id, id))
        .returning();
      if (row) await addReturn(tx, manager, najaf.id, row);
    }
    await sendReturns(tx, mine, najaf.id);
  });
}

/** واحد بلا مندوب، وواحد أُسند، وواحد فات موعده */
async function addRequests(
  db: Db,
  { najafManager, najafCourier }: DemoCompany["people"],
  branchId: number,
  merchantIds: number[],
): Promise<void> {
  const manager = actorFrom(najafManager);
  const service = new PickupsService(db);
  const { calendar } = await db.asSystem((tx) => workplaceOf(tx, branchId));
  const [time] = pickupTimes(new Date(), { calendar });
  if (!time) throw new Error("no time for the demo pickups");
  const ids: number[] = [];
  for (const merchantId of merchantIds) {
    const asked = { requestId: crypto.randomUUID(), merchantId, storeId: null, note: null };
    ids.push((await service.askFor(manager, { ...asked, ...time }, META)).id);
  }
  const [, assigned, late] = ids;
  if (!assigned || !late) throw new Error("no merchants for the demo pickups");
  await service.assign(manager, assigned, najafCourier.id);
  await db.asSystem((tx) =>
    tx
      .update(pickups)
      .set({
        day: sql`${pickups.day} - 2`,
        dueAt: sql`${pickups.dueAt} - interval '2 days'`,
        missed: "closed",
      })
      .where(eq(pickups.id, late)),
  );
}

/** بيد موظف الإدخال في المتجر. يعيد أرقامها */
async function addTonight(db: Db, { storeId }: { storeId: number }): Promise<string[]> {
  const { clerk, areaId } = await db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .innerJoin(merchantMemberStores, eq(merchantMemberStores.memberId, merchantMembers.id))
      .where(
        and(eq(merchantMemberStores.storeId, storeId), eq(merchantMembers.job, "order_entry")),
      );
    const [area] = await tx
      .select({ id: areas.id })
      .from(areas)
      .where(and(eq(areas.governorate, "karbala"), eq(areas.name, "حي الزهراء")));
    const clerk = found && (await loadMember(tx, found.id));
    if (!clerk || !area) throw new Error("no clerk or area for the demo handovers");
    return { clerk, areaId: area.id };
  });
  const writer = new OwnShipmentsWriter(db, new Events());
  const numbers: string[] = [];
  for (const [recipientName, recipientPhone, codAmount] of TONIGHT) {
    const body = ownShipmentBody.parse({
      ...{ requestId: crypto.randomUUID(), storeId, reference: null },
      ...{ recipientName, recipientPhone, recipientPhone2: null },
      ...{ governorate: "karbala", areaId, address: "قرب المدرسة" },
      ...{ codAmount, declaredValue: codAmount === 0 ? 40_000 : null },
      ...{ pieces: 1, description: "ملابس", notes: null, allowOpen: false },
    });
    numbers.push((await writer.create(clerk, body, META)).number);
  }
  return numbers;
}
