/**
 * يقرأ كل تذكرة جديدة بجانب الموظف: يلخصها، ويرفع أولويتها إن لزم، ويجيب عما يعرفه النظام.
 * التذكرة تصل الموظف في لحظتها، فلا يؤخرها هذا ولا يمنعه إذا وقف.
 */
import {
  ANSWERED_BY_FACTS,
  ASSISTANT_READ_MINUTES,
  changeWay,
  flawInAnswer,
  isAbove,
  MONEY_TOPICS,
  mayAskChange,
  needsPerson,
  ownChangeBody,
  PERSONAL_TOPICS,
  TICKET_TOPICS,
} from "@dahab/shared";
import { and, asc, eq, gt, isNull, ne, notInArray, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { assistantChanges, shipments, ticketReadings, tickets } from "../../db/schema/index.ts";
import { isModuleOnAt } from "../../lib/switches.ts";
import { currentValue, situationOf } from "../changes/change-facts.ts";
import { loadWorker } from "../merchant-team/places.ts";
import { addEvent, lockTicket, saveTicket, type TicketRow } from "../tickets/ticket-file.ts";
import { answered, raise, retopic, theirTurn } from "../tickets/ticket-moves.ts";
import { hasBudget, settingsOf, spendOn } from "./budget.ts";
import { factAnswer } from "./fact-answers.ts";
import type { LanguageModel } from "./model/language-model.ts";
import { type RawReading, READING_RULES, readingShape, readingText } from "./reading-rules.ts";
import { isAutomatic } from "./reply-trials.ts";

/** في الدورة الواحدة. الباقي في التي بعدها، أو يبقى للموظف وحده */
const AT_ONCE = 10;
const COMPANY = 0;

/** ما لا يُرسل إلى مزود أصلاً: شكوى على مدير، وخطر على شخص، وحساب مخترق، وكل طارئ */
const WAITING = and(
  eq(tickets.status, "open"),
  isNull(tickets.closedAt),
  eq(tickets.isPrivate, false),
  notInArray(tickets.topic, [...PERSONAL_TOPICS]),
  ne(tickets.priority, "emergency"),
  isNull(tickets.repliedAt),
  gt(tickets.openedAt, sql`now() - make_interval(mins => ${ASSISTANT_READ_MINUTES})`),
  sql`not exists (select 1 from ${ticketReadings} where ${ticketReadings.ticketId} = ${tickets.id})`,
);

export class TicketReader {
  readonly #db: Db;
  readonly #model: LanguageModel | null;
  readonly #onError: (error: unknown) => void;
  readonly #module: string;

  constructor(
    db: Db,
    {
      model,
      onError,
      module,
    }: { model: LanguageModel | null; onError: (error: unknown) => void; module: string },
  ) {
    this.#db = db;
    this.#model = model;
    this.#onError = onError;
    this.#module = module;
  }

  async run(): Promise<void> {
    const model = this.#model;
    if (!model) return;
    const taken = await this.#db.asSystem((tx) => this.#take(tx));
    await Promise.all(
      taken.map((ticket) => this.#read(model, ticket).catch((error) => this.#onError(error))),
    );
  }

  /** يحجزها بسطر فارغ، فلا يقرؤها سيرفر آخر ولا تُعاد بعد فشل */
  async #take(tx: Tx): Promise<TicketRow[]> {
    if (!(await hasBudget(tx))) return [];
    const found = await tx
      .select()
      .from(tickets)
      .where(WAITING)
      .orderBy(asc(tickets.openedAt))
      .limit(AT_ONCE)
      .for("update", { skipLocked: true });
    const mine: TicketRow[] = [];
    for (const ticket of found) {
      if (await isModuleOnAt(tx, this.#module, ticket.branchId ?? COMPANY)) mine.push(ticket);
    }
    if (mine.length === 0) return [];
    // قد ينتهي حجز آخر بعد بدء الاستعلام وقبل قفل التذكرة. الحجز لمن أُدرج سطره فقط.
    const inserted = await tx
      .insert(ticketReadings)
      .values(mine.map(({ id }) => ({ ticketId: id })))
      .onConflictDoNothing({ target: ticketReadings.ticketId })
      .returning({ ticketId: ticketReadings.ticketId });
    const claimed = new Set(inserted.map(({ ticketId }) => ticketId));
    return mine.filter(({ id }) => claimed.has(id));
  }

  async #read(model: LanguageModel, { id, asker, topic, text }: TicketRow): Promise<void> {
    let spent = 0;
    try {
      const reading = await model.read(
        {
          rules: READING_RULES,
          text: readingText({ asker, topic, text }),
          shape: readingShape,
          signal: AbortSignal.timeout(ASSISTANT_READ_MINUTES * 60_000),
        },
        (micros) => {
          spent += micros;
        },
      );
      await this.#db.asSystem((tx) => use(tx, id, reading));
    } finally {
      await spendOn(this.#db, "tickets", spent);
    }
  }
}

/** بصلاحية النظام. ما سبقه إليه موظف يبقى كما تركه، وتُحفظ القراءة له وحدها */
async function use(tx: Tx, id: number, raw: RawReading): Promise<void> {
  const before = await lockTicket(tx, id);
  const isUntouched = before.status === "open" && before.repliedAt === null;
  const ticket = isUntouched ? await sorted(tx, before, raw) : before;
  const isForPerson = raw.path === "person" || needsPerson(ticket.topic) || needsPerson(raw.topic);
  const reply = replyOf(raw, ticket);
  await tx
    .update(ticketReadings)
    .set({ ...raw, reply })
    .where(eq(ticketReadings.ticketId, id));
  if (!isUntouched) return;
  // صاحب المكالمة لا يقرأ التطبيق، فيرد عليه الموظف نفسه
  const isInApp = ticket.channel !== "phone";
  if (!isForPerson && raw.path === "facts" && isAsking(ticket)) {
    const answer = await factAnswer(tx, ticket);
    if (answer && isInApp) return send(tx, ticket, answer);
    if (answer) await suggest(tx, id, answer);
    return;
  }
  if (!isForPerson && raw.path === "change" && isInApp && (await propose(tx, ticket, raw))) return;
  const isUsual = !isAbove(ticket.priority, "normal");
  if (reply && isInApp && isUsual && (await isAutomatic(tx, ticket.topic))) {
    await send(tx, ticket, reply);
  }
}

/** العاجل ليس سؤالاً، ويراه موظف */
const isAsking = ({ topic, priority }: TicketRow): boolean =>
  !isAbove(priority, "high") && (ANSWERED_BY_FACTS as readonly string[]).includes(topic);

function replyOf({ reply, topic }: RawReading, ticket: TicketRow): string | null {
  if (!reply || needsPerson(topic) || needsPerson(ticket.topic)) return null;
  return flawInAnswer(reply, [ticket.text]) ? null : reply;
}

/** يصحح «شيء آخر»، ويرفع الأولوية ولا يخفضها */
async function sorted(
  tx: Tx,
  ticket: TicketRow,
  { topic, priority }: RawReading,
): Promise<TicketRow> {
  // تغيير النوع يغير من يرى الطلب من فريقه، فلا يُنقل إلى مال أو شكوى بقول النموذج
  const isPersonal = [...PERSONAL_TOPICS, ...MONEY_TOPICS].some((one) => one === topic);
  const mayMove = !("needsShipment" in TICKET_TOPICS[topic]) || ticket.shipmentId !== null;
  if (ticket.topic === "other" && topic !== "other" && !isPersonal && mayMove) {
    await retopic(tx, null, ticket, topic);
  }
  const moved = await lockTicket(tx, ticket.id);
  if (!isAbove(priority, moved.priority)) return moved;
  await raise(tx, null, moved, { step: "raise", priority, note: "رفعها المساعد بعد قراءتها" });
  return lockTicket(tx, ticket.id);
}

const suggest = (tx: Tx, ticketId: number, reply: string) =>
  tx.update(ticketReadings).set({ reply }).where(eq(ticketReadings.ticketId, ticketId));

async function send(tx: Tx, ticket: TicketRow, text: string): Promise<void> {
  await saveTicket(tx, ticket.id, { ...answered(ticket), ...theirTurn("solved") });
  await addEvent(tx, ticket.id, "assistant", null, text);
  await tx
    .update(ticketReadings)
    .set({ sent: text, verdict: "automatic", judgedAt: sql`now()` })
    .where(eq(ticketReadings.ticketId, ticket.id));
}

/** بطاقة تغيير داخل التذكرة، يؤكدها من كتبها من التطبيق. false إذا يحتاج موظفاً */
async function propose(tx: Tx, ticket: TicketRow, { change }: RawReading): Promise<boolean> {
  const { shipmentId, merchantId, openedByMember } = ticket;
  if (!change || shipmentId === null || merchantId === null || openedByMember === null)
    return false;
  const { kind, value } = change;
  const { stoppedKinds } = await settingsOf(tx);
  const writer = await loadWorker(tx, openedByMember);
  const wanted = ownChangeBody.safeParse({
    ...{ requestId: crypto.randomUUID(), reason: null, kind, value },
  });
  if (!writer || !wanted.success || stoppedKinds.includes(kind)) return false;
  const [row] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId));
  // ما لم نستلمه يعدله صاحبه من شاشته، ولا يمر بطلب
  if (!row || row.status === "new" || !mayAskChange(writer, kind)) return false;
  const { facts } = await situationOf(tx, row);
  const { way, why } = changeWay(kind, facts);
  const before = currentValue(kind, row);
  const after = wanted.data.value;
  if (way === "no" || way === "staff" || (after !== null && after === before)) return false;
  await tx
    .insert(assistantChanges)
    .values({ ticketId: ticket.id, merchantId, shipmentId, kind, before, after, way, why });
  await saveTicket(tx, ticket.id, { ...answered(ticket), ...theirTurn("waiting") });
  await addEvent(tx, ticket.id, "assistant", null, "جهزنا التغيير. راجعه وأكده لننفذه");
  return true;
}
