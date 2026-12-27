/** ما كتبه المساعد الذكي: تذاكر لخصها وحُكم على ردوده فيها، ومحادثة في عينة الأسبوع */
import { isoDayOf, type TicketTopic } from "@dahab/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  assistantChats,
  assistantMessages,
  assistantMonths,
  merchantMembers,
  moduleSwitches,
  shipments,
  ticketReadings,
  tickets,
} from "../../db/schema/index.ts";

interface Read {
  summary: string;
  nextStep: string | null;
  reply: string | null;
}
const OPEN: Partial<Record<TicketTopic, Read>> = {
  change: {
    summary: "يريد الزبون استلام شحنته في مكان عمله بدل البيت، ولم يكتب العنوان الجديد.",
    nextStep: "اسأله عن عنوان عمله، ثم غيّره من بطاقة الشحنة.",
    reply: "وصلنا طلبك. اكتب لنا المنطقة وأقرب نقطة دالة لمكان عملك، ونغيّر العنوان اليوم.",
  },
  damaged: {
    summary: "وصل الزبون نصف الطلب، ويقول إن الباقي غير موجود.",
    nextStep: "افتح قضية نقص، واطلب صورة ما وصل.",
    reply: null,
  },
};
const CLOSED: Read = {
  summary: "سأل عن أمر في شحنته، وأجابه الموظف من بياناتها.",
  nextStep: null,
  reply: "راجعنا طلبك وأجبناك، وإذا بقي شيء فاكتب لنا.",
};

export async function addAssistantScenes(db: Db, merchantId: number): Promise<void> {
  await db.asSystem(async (tx) => {
    // ردوده في التجربة بقواعد ثابتة، فلا ينتظر تشغيله حساباً ولا رأي المحامي
    await tx.insert(moduleSwitches).values({ module: "assistant", enabled: true });
    await tx.insert(assistantMonths).values({
      ...{ month: `${isoDayOf(new Date()).slice(0, 7)}-01`, chats: 412, tickets: 96 },
      spentMicros: 3_420_000,
    });
    // تُحجز كل التذاكر، فلا يجيب عنها حين يبدأ السيرفر بعد التعبئة
    const all = await tx.select().from(tickets);
    await tx.insert(ticketReadings).values(
      all.map(({ id, topic, priority, status, closedAt }) => {
        const read = closedAt ? CLOSED : status === "open" ? OPEN[topic] : undefined;
        const verdict = { verdict: "sent", judgedAt: closedAt, sent: CLOSED.reply } as const;
        return {
          ticketId: id,
          ...(read && { ...read, topic, priority }),
          ...(closedAt && verdict),
        };
      }),
    );
    await addChat(tx, merchantId);
  });
}

async function addChat(tx: Tx, merchantId: number): Promise<void> {
  const [owner] = await tx
    .select({ id: merchantMembers.id })
    .from(merchantMembers)
    .where(and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.job, "owner")));
  const [parcel] = await tx
    .select({ number: shipments.number })
    .from(shipments)
    .where(and(eq(shipments.merchantId, merchantId), inArray(shipments.status, ["at_warehouse"])))
    .orderBy(asc(shipments.id))
    .limit(1);
  if (!owner || !parcel) throw new Error("no merchant for the demo assistant");
  // محادثة أمس، فيبدأ التاجر اليوم بمحادثة جديدة
  const lastAt = new Date(Date.now() - 26 * 3_600_000);
  const { id: chatId } = onlyRow(
    await tx
      .insert(assistantChats)
      .values({ memberId: owner.id, merchantId, lastAt })
      .returning({ id: assistantChats.id }),
  );
  await tx.insert(assistantMessages).values([
    { chatId, isMine: true, text: `شحنة ${parcel.number} الزبون يريدها باجر العصر` },
    { chatId, isMine: false, text: "جهزت تأجيلها إلى الغد. راجع البطاقة ثم أكدها." },
  ]);
}
