/** تذاكر من كل حال: تنتظر الجواب، وتنتظر صاحبها، وصارت قضية، وأُغلقت بتقييم */
import type { TicketBody, TicketStepBody } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchants, shipments } from "../../db/schema/index.ts";
import { TicketStepsService } from "../../modules/tickets/ticket-steps.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import type { DemoParcels } from "./parcels.ts";

const META = { ip: "127.0.0.1", userAgent: null };

export async function addTicketScenes(
  db: Db,
  { people, najaf }: DemoCompany,
  parcels: DemoParcels,
): Promise<void> {
  const { delivered, merchantId } = await db.asSystem(async (tx) => {
    const rows = await tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.status, "delivered"),
          eq(shipments.destinationBranchId, najaf.id),
          eq(shipments.currentBranchId, najaf.id),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(2);
    const [merchant] = await tx
      .select({ id: merchants.id })
      .from(merchants)
      .where(eq(merchants.branchId, najaf.id))
      .orderBy(asc(merchants.id))
      .limit(1);
    return { delivered: rows.map(({ number }) => number), merchantId: merchant?.id ?? null };
  });
  const support = actorFrom(people.najafSupport);
  const tickets = new TicketStepsService(db);
  const open = async (about: Partial<TicketBody>, ...steps: TicketStepBody[]) => {
    const { id } = await tickets.open(
      support,
      {
        requestId: crypto.randomUUID(),
        asker: "customer",
        topic: "where_is",
        priority: null,
        number: null,
        merchantId: null,
        name: null,
        phone: null,
        aboutId: null,
        text: "أين طلبي؟",
        ...about,
      },
      META,
    );
    for (const step of steps) await tickets.step(support, id, step, META);
  };
  const [broken, half] = delivered;
  const [late, later, atDoor] = await parcels.out(3);
  const [stored] = await parcels.stored(1);
  if (!broken || !half || !late || !later || !atDoor || !stored || merchantId === null) {
    throw new Error("no shipments for demo tickets");
  }
  const byMerchant = { asker: "merchant", merchantId } as const;
  await open(
    { number: late, text: "وعدتموني أمس ولم يتصل بي أحد" },
    { step: "solve", note: "عند المندوب اليوم، ويصل قبل المساء" },
    { step: "confirm", rating: "good", note: null },
  );
  await open(
    { ...byMerchant, topic: "statement", text: "سطر في كشفي فيه أجرة 7,000 والاتفاق 5,000" },
    { step: "solve", note: "الشحنة خارج مركز المحافظة، وهذا سعرها في اتفاقك" },
    { step: "confirm", rating: "bad", note: "تأخر الرد يومين" },
  );
  await open(
    { ...byMerchant, topic: "pickup", text: "عندي عشر شحنات تنتظر، متى يأتي المندوب؟" },
    { step: "ask", note: "من أي متجر من متاجرك، وحتى أي ساعة مفتوح؟" },
  );
  await open(
    { number: broken, topic: "damaged", text: "فتحت الصندوق أمام المندوب والزجاج مكسور" },
    { step: "to_case", kind: "damaged_at_door", courierId: null, note: "الزجاج مكسور عند الفتح" },
  );
  await open({ number: later, text: "أين طلبي؟ قلتم يصل اليوم" });
  await open({ number: half, topic: "damaged", text: "وصلني نصف الطلب، والباقي غير موجود" });
  await open({ ...byMerchant, topic: "payout", text: "متى تصلني دفعة هذا الأسبوع؟" });
  await open({
    number: atDoor,
    topic: "courier_waiting",
    text: "المندوب عندي الآن والمبلغ غير الذي اتفقت عليه",
  });
  await open({ number: stored, topic: "change", text: "أريدها على عنوان عملي وليس البيت" });
}
