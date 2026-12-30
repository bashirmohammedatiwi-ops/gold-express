/** ما يجده صاحب المتجر في «المساعدة»: تعويض ينتظر رده، وطلب من فريقه أجبنا عنه */
import type { Status } from "@dahab/shared";
import { and, asc, desc, eq, inArray, notExists, type SQL } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { cases, merchantMembers, shipments } from "../../db/schema/index.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { CaseStepsService } from "../../modules/cases/case-steps.service.ts";
import { CompensationsService } from "../../modules/compensations/compensations.service.ts";
import { OwnTicketsService } from "../../modules/merchant-help/own-tickets.service.ts";
import { loadMember } from "../../modules/merchant-team/places.ts";
import { PhotosService } from "../../modules/photos/photos.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { TicketStepsService } from "../../modules/tickets/ticket-steps.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import { brokenBox } from "./photos.ts";

const ON_WAY: Status[] = ["at_warehouse", "in_transit", "out_for_delivery"];

export async function addHelpScenes(
  db: Db,
  photoStore: FileStore,
  { people, najaf }: DemoCompany,
  [mine]: number[],
): Promise<void> {
  if (mine === undefined) throw new Error("no merchant for the demo help");
  const { returned, late, member } = await db.asSystem(async (tx) => {
    const [asker] = await tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .where(and(eq(merchantMembers.merchantId, mine), eq(merchantMembers.job, "customer_service")))
      .orderBy(asc(merchantMembers.id));
    const member = asker && (await loadMember(tx, asker.id));
    const [storeId] = member?.storeIds ?? [];
    if (!member || storeId === undefined) throw new Error("no customer service for the demo help");
    const latest = async (where: SQL | undefined) => {
      const [row] = await tx
        .select({ number: shipments.number })
        .from(shipments)
        .where(
          and(
            eq(shipments.merchantId, mine),
            where,
            notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
          ),
        )
        .orderBy(desc(shipments.id))
        .limit(1);
      if (!row) throw new Error("no shipment for the demo help");
      return row.number;
    };
    const here = eq(shipments.currentBranchId, najaf.id);
    return {
      returned: await latest(and(here, eq(shipments.status, "returned"))),
      // في أي مرحلة، فما عند المندوبين عدده من ساعة التشغيل
      late: await latest(and(eq(shipments.storeId, storeId), inArray(shipments.status, ON_WAY))),
      member,
    };
  });
  const support = actorFrom(people.najafSupport);
  const admin = actorFrom(people.admin);

  const caseId = await new CaseStepsService(db).report(
    support,
    {
      ...{ kind: "return_damaged", number: returned, note: "قال التاجر إن الجهاز عاد مكسوراً" },
      ...{ courierId: null, merchantId: null, branchId: null, value: 0 },
    },
    META,
  );
  const compensations = new CompensationsService(db, new OperationsService(db, demoEvents()));
  const claim = await compensations.propose(
    support,
    caseId,
    {
      ...{ reason: "partial", basis: "invoice", amount: 180_000, isMass: false },
      note: "قيمة الجهاز في فاتورة الشراء",
    },
    META,
  );
  const note = "كانت سليمة عند الاستلام، والتلف حدث عندنا.";
  await compensations.step(admin, claim, { step: "approve", note }, META);

  const { ticket } = await new OwnTicketsService(db).report(
    member,
    {
      ...{ requestId: crypto.randomUUID(), problem: "late", number: late },
      ...{ payoutId: null, isCourier: false, text: "الزبون يسأل عنها كل يوم", photoIds: [] },
    },
    META,
  );
  const answer = "نتابعها مع الفرع، وتصل قبل المساء.";
  await new TicketStepsService(db).step(support, ticket.id, { step: "solve", note: answer }, META);
  await reportDamaged(db, photoStore, { merchantId: mine, branchId: najaf.id });
}

/** مطالبة من صاحب المتجر ومعها صورتاها */
async function reportDamaged(
  db: Db,
  store: FileStore,
  { merchantId, branchId }: { merchantId: number; branchId: number },
): Promise<void> {
  const { owner, number } = await db.asSystem(async (tx) => {
    const [first] = await tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .where(and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.job, "owner")));
    const owner = first && (await loadMember(tx, first.id));
    const [shipment] = await tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.merchantId, merchantId),
          eq(shipments.status, "delivered"),
          eq(shipments.currentBranchId, branchId),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
        ),
      )
      .orderBy(desc(shipments.id))
      .limit(1);
    if (!owner || !shipment) throw new Error("no shipment for the demo photos");
    return { owner, number: shipment.number };
  });
  const photos = new PhotosService(db, store);
  const box = await photos.receive(owner, await brokenBox("#e8e2d0"), new Date().toISOString());
  const piece = await photos.receive(owner, await brokenBox("#8a5f36"), undefined);
  await new OwnTicketsService(db).report(
    owner,
    {
      ...{ requestId: crypto.randomUUID(), problem: "damaged", number, payoutId: null },
      ...{ isCourier: false, text: "العلبة مفتوحة والجهاز مكسور من طرفه" },
      photoIds: [box.id, piece.id],
    },
    META,
  );
}
