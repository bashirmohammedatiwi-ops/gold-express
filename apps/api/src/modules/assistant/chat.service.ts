/** محادثة التاجر مع المساعد. بلا جواب خلال المهلة ينتقل إلى النموذج العادي، ونصه محفوظ عنده */
import {
  ASSISTANT_ANSWER_SECONDS,
  ASSISTANT_CHAT_DAYS,
  ASSISTANT_CHAT_HOURS,
  ASSISTANT_MESSAGES_A_DAY,
  type AssistantChat,
  type AssistantFact,
  type AssistantMessageBody,
  flawInAnswer,
  urgentWordIn,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  assistantChanges,
  assistantChats,
  assistantMessages,
  shipments,
  urgentWords,
} from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { TODAY } from "../../lib/today.ts";
import type { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import type { OwnShipmentsReader } from "../merchant-shipments/own-shipments.reader.ts";
import { changesWhere, type NewAssistantChange } from "./assistant-changes.ts";
import { hasBudget, settingsOf, spendOn } from "./budget.ts";
import { CHAT_RULES, situationText } from "./chat-rules.ts";
import { CHAT_TOOLS, ChatTools } from "./chat-tools.ts";
import type { EmployeeDesk } from "./employee-desk.ts";
import type { LanguageModel, Said } from "./model/language-model.ts";

interface Services {
  model: LanguageModel | null;
  shipments: Pick<OwnShipmentsReader, "list" | "get">;
  money: Pick<OwnMoneyService, "get">;
  desk: EmployeeDesk;
  onError: (error: unknown) => void;
}
/** ما يقرؤه النموذج من المحادثة. ما قبلها قديم ويزيد الكلفة */
const MOST_REMEMBERED = 20;
const HANDED_OVER = "وصل طلبك موظفاً عندنا، ويرد عليك في طلباتك.";

const unavailable = () =>
  new AppError(503, "assistant_unavailable", "المساعد لا يرد الآن. اكتب طلبك في النموذج");

interface Answer {
  text: string;
  facts: AssistantFact[];
  changes: NewAssistantChange[];
}

export class AssistantChatService {
  readonly #db: Db;
  readonly #services: Services;

  constructor(db: Db, services: Services) {
    this.#db = db;
    this.#services = services;
  }

  get(member: Member): Promise<AssistantChat> {
    return this.#db.asMember(member, async (tx) => {
      const chat = await currentChat(tx, member);
      return {
        isReady:
          this.#services.model !== null &&
          (await hasBudget(tx)) &&
          (await saidToday(tx, member)) < ASSISTANT_MESSAGES_A_DAY,
        messages: chat ? await messagesOf(tx, chat.id) : [],
      };
    });
  }

  async send(member: Member, body: AssistantMessageBody): Promise<AssistantChat> {
    const started = await this.#start(member, body);
    if (started) {
      const answer = await this.#answer(member, body, started.said).catch(async (error) => {
        this.#services.onError(error);
        await this.#giveUp(member, started.messageId);
        throw unavailable();
      });
      await this.#db.asMember(member, (tx) => save(tx, member, started.chatId, answer));
    }
    return this.get(member);
  }

  /** null إذا وصلت الرسالة نفسها من قبل */
  #start(member: Member, { requestId, text }: AssistantMessageBody) {
    return this.#db.asMember(member, async (tx) => {
      if (!this.#services.model || !(await hasBudget(tx))) throw unavailable();
      if ((await saidToday(tx, member)) >= ASSISTANT_MESSAGES_A_DAY) throw unavailable();
      const { id: chatId } =
        (await currentChat(tx, member)) ??
        onlyRow(
          await tx
            .insert(assistantChats)
            .values({ memberId: member.id, merchantId: member.merchantId })
            .returning(),
        );
      const [mine] = await tx
        .insert(assistantMessages)
        .values({ chatId, requestId, isMine: true, text })
        .onConflictDoNothing({ target: assistantMessages.requestId })
        .returning();
      if (!mine) return null;
      await tx
        .update(assistantChats)
        .set({ lastAt: new Date() })
        .where(eq(assistantChats.id, chatId));
      const latest = await tx
        .select({ isMine: assistantMessages.isMine, text: assistantMessages.text })
        .from(assistantMessages)
        .where(shownIn(chatId))
        .orderBy(desc(assistantMessages.id))
        .limit(MOST_REMEMBERED);
      return { chatId, messageId: mine.id, said: startingWithHim(latest.reverse()) };
    });
  }

  async #answer(
    member: Member,
    { text: words, number }: AssistantMessageBody,
    said: readonly Said[],
  ): Promise<Answer> {
    const { model, onError: _, ...services } = this.#services;
    if (!model) throw unavailable();
    const { stoppedKinds, urgent } = await this.#db.asMember(member, async (tx) => ({
      ...(await settingsOf(tx)),
      urgent: urgentWordIn(
        words,
        (await elevated(tx, () => tx.select().from(urgentWords))).map(({ word }) => word),
      ),
    }));
    const tools = new ChatTools(services, member, { words, stoppedKinds });
    const handOver = async (): Promise<Answer> => {
      await tools.callEmployee({ topic: "other", number, summary: null });
      const tickets = tools.facts.filter(({ ticketId }) => ticketId !== null);
      return { text: HANDED_OVER, facts: tickets.slice(-1), changes: [] };
    };
    // الخطر لا ينتظر النموذج
    if (urgent) return handOver();
    const situation = situationText(member, number);
    let spent = 0;
    try {
      const text = await model.talk(
        {
          ...{ rules: CHAT_RULES, situation, said, tools: CHAT_TOOLS },
          use: (name, input) => tools.use(name, input),
          signal: AbortSignal.timeout(ASSISTANT_ANSWER_SECONDS * 1000),
        },
        (micros) => {
          spent += micros;
        },
      );
      const known = [situation, ...said.map((one) => one.text), ...tools.read];
      if (flawInAnswer(text, known)) return await handOver();
      return { text, facts: tools.facts, changes: tools.changes };
    } finally {
      await spendOn(this.#db, "chats", spent);
    }
  }

  /** لم يُجب عنها، فيعيد إرسالها بالرقم نفسه أو يكتبها في النموذج */
  async #giveUp(member: Member, messageId: number): Promise<void> {
    await this.#db.asMember(member, (tx) =>
      tx
        .update(assistantMessages)
        .set({ isUnanswered: true, requestId: null })
        .where(eq(assistantMessages.id, messageId)),
    );
  }
}

/** المحادثات كلام ناس، فلا تبقى بعد مدة مراجعتها */
export async function forgetOldChats(db: Db): Promise<void> {
  await db.asSystem((tx) =>
    tx
      .delete(assistantChats)
      .where(lt(assistantChats.lastAt, sql`now() - make_interval(days => ${ASSISTANT_CHAT_DAYS})`)),
  );
}

/** النموذج يقبل محادثة أولها كلام التاجر */
const startingWithHim = (said: Said[]): Said[] =>
  said.slice(said.findIndex(({ isMine }) => isMine));

const shownIn = (chatId: number) =>
  and(eq(assistantMessages.chatId, chatId), eq(assistantMessages.isUnanswered, false));

async function currentChat(tx: Tx, member: Member) {
  const [chat] = await tx
    .select({ id: assistantChats.id })
    .from(assistantChats)
    .where(
      and(
        eq(assistantChats.memberId, member.id),
        gt(assistantChats.lastAt, sql`now() - make_interval(hours => ${ASSISTANT_CHAT_HOURS})`),
      ),
    )
    .orderBy(desc(assistantChats.id))
    .limit(1);
  return chat;
}

async function saidToday(tx: Tx, { id }: Member): Promise<number> {
  const { said } = onlyRow(
    await tx
      .select({ said: sql<number>`count(*)::int` })
      .from(assistantMessages)
      .innerJoin(assistantChats, eq(assistantChats.id, assistantMessages.chatId))
      .where(
        and(
          eq(assistantChats.memberId, id),
          gte(assistantChats.lastAt, TODAY),
          eq(assistantMessages.isMine, true),
          gte(assistantMessages.at, TODAY),
        ),
      ),
  );
  return said;
}

async function messagesOf(tx: Tx, chatId: number): Promise<AssistantChat["messages"]> {
  const rows = await tx
    .select()
    .from(assistantMessages)
    .where(shownIn(chatId))
    .orderBy(asc(assistantMessages.id));
  const ids = rows.map(({ id }) => id);
  const prepared =
    ids.length > 0 ? await changesWhere(tx, inArray(assistantChanges.messageId, ids)) : [];
  return rows.map(({ id, at, isMine, text, facts }) => ({
    ...{ id, isMine, text, facts, at: at.toISOString() },
    changes: prepared.flatMap(({ messageId, change }) => (messageId === id ? change : [])),
  }));
}

async function save(
  tx: Tx,
  { merchantId }: Member,
  chatId: number,
  { text, facts, changes }: Answer,
): Promise<void> {
  const { id: messageId } = onlyRow(
    await tx
      .insert(assistantMessages)
      .values({ chatId, isMine: false, text, facts })
      .returning({ id: assistantMessages.id }),
  );
  for (const { number, ...change } of changes) {
    // قرأها الموظف قبل لحظة بصلاحيته
    const { id: shipmentId } = onlyRow(
      await elevated(tx, () =>
        tx.select({ id: shipments.id }).from(shipments).where(eq(shipments.number, number)),
      ),
    );
    await tx.insert(assistantChanges).values({ ...change, messageId, merchantId, shipmentId });
  }
}
