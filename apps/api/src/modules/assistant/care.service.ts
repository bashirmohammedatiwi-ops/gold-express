/** المساعد من جهة الإدارة: حده وما يُسمح له به، وعينة الأسبوع التي يراجعها موظف */
import {
  type AssistantReview,
  type AssistantReviews,
  type AssistantSettings,
  type AssistantSettingsBody,
  type assistantReviewBody,
  CHANGES,
  mayAutomate,
  needsPerson,
  topicOf,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  assistantChats,
  assistantMessages,
  assistantSettings,
  merchants,
  ticketReadings,
  tickets,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { monthOf, settingsOf } from "./budget.ts";
import type { LanguageModel } from "./model/language-model.ts";
import { trialsOf } from "./reply-trials.ts";

/** ما يُراجع كل أسبوع من المحادثات والتذاكر معاً */
const WEEKLY = 50;
const LAST_WEEK = sql`now() - interval '7 days'`;

const described = ({ capUsd, stoppedKinds, automaticTopics }: AssistantSettingsBody) => ({
  "الحد الشهري بالدولار": capUsd,
  "تغييرات لا يجهزها": stoppedKinds.map((kind) => CHANGES[kind]).join("، "),
  "ردود بلا موظف": automaticTopics.map((topic) => topicOf(topic).label).join("، "),
});

export class AssistantCareService {
  readonly #db: Db;
  readonly #model: LanguageModel | null;

  constructor(db: Db, model: LanguageModel | null) {
    this.#db = db;
    this.#model = model;
  }

  settings(actor: Actor): Promise<AssistantSettings> {
    return this.#db.asActor(actor, async (tx) => {
      const { id: _, ...settings } = await settingsOf(tx);
      const { isOver: _over, ...month } = await monthOf(tx, settings.capUsd);
      const trials = await trialsOf(tx);
      return {
        ...settings,
        month,
        isConnected: this.#model !== null,
        isRehearsal: this.#model?.isRehearsal ?? false,
        topics: trials.map((trial) => ({ ...trial, mayAutomate: mayAutomate(trial) })),
      };
    });
  }

  set(actor: Actor, wanted: AssistantSettingsBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const before = onlyRow(await tx.select().from(assistantSettings).for("update"));
      const added = wanted.automaticTopics.filter((one) => !before.automaticTopics.includes(one));
      const trials = await trialsOf(tx);
      for (const topic of added) {
        const trial = trials.find((one) => one.topic === topic);
        if (needsPerson(topic) || !trial || !mayAutomate(trial)) {
          throw invalidField(
            "automaticTopics",
            `«${topicOf(topic).label}» لم يصل بعد إلى موافقة 95% على 100 اقتراح`,
          );
        }
      }
      const changed = changes(described(before), described(wanted));
      if (!changed) return;
      await tx.update(assistantSettings).set(wanted);
      await writeAudit(tx, meta, { actor, action: "assistant.settings_changed", ...changed });
    });
  }

  /** العينة نفسها طول الأسبوع، وينقص منها ما رُوجع */
  reviews(actor: Actor): Promise<AssistantReviews> {
    assertHeadOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      const chats = await tx
        .select({
          id: assistantChats.id,
          at: assistantChats.lastAt,
          isRight: assistantChats.isRight,
        })
        .from(assistantChats)
        .where(gt(assistantChats.lastAt, LAST_WEEK))
        .orderBy(sql`md5(${assistantChats.id}::text)`)
        .limit(WEEKLY);
      const readings = await tx
        .select({ id: ticketReadings.ticketId, isRight: ticketReadings.isRight })
        .from(ticketReadings)
        .where(and(gt(ticketReadings.at, LAST_WEEK), isNotNull(ticketReadings.summary)))
        .orderBy(sql`md5(${ticketReadings.ticketId}::text)`)
        .limit(WEEKLY);
      const half = WEEKLY / 2;
      const chosenChats = chats.slice(0, Math.max(half, WEEKLY - readings.length));
      const chosenReadings = readings.slice(0, WEEKLY - chosenChats.length);
      const all = [...chosenChats, ...chosenReadings];
      const waiting = (rows: { id: number; isRight: boolean | null }[]) =>
        rows.filter(({ isRight }) => isRight === null).map(({ id }) => id);
      return {
        items: [
          ...(await chatsShown(tx, waiting(chosenChats))),
          ...(await readingsShown(tx, waiting(chosenReadings))),
        ],
        reviewed: all.filter(({ isRight }) => isRight !== null).length,
        wrong: all.filter(({ isRight }) => isRight === false).length,
      };
    });
  }

  review(actor: Actor, { kind, id, isRight, note }: z.output<typeof assistantReviewBody>) {
    assertHeadOffice(actor);
    if (!isRight && !note) throw invalidField("note", "اكتب ما كان يجب أن يفعله");
    const said = { isRight, reviewNote: note, reviewedAt: new Date() };
    return this.#db.asActor(actor, async (tx) => {
      const done =
        kind === "chat"
          ? await tx
              .update(assistantChats)
              .set(said)
              .where(and(eq(assistantChats.id, id), isNull(assistantChats.reviewedAt)))
              .returning({ id: assistantChats.id })
          : await tx
              .update(ticketReadings)
              .set(said)
              .where(and(eq(ticketReadings.ticketId, id), isNull(ticketReadings.reviewedAt)))
              .returning({ id: ticketReadings.ticketId });
      if (done.length === 0) throw new AppError(409, "reviewed", "راجعها غيرك");
    });
  }
}

function assertHeadOffice({ scope }: Actor): void {
  if (scope !== "company") throw forbidden("تراجعها الإدارة العامة");
}

async function chatsShown(tx: Tx, ids: number[]): Promise<AssistantReview[]> {
  if (ids.length === 0) return [];
  const chats = await tx
    .select({ id: assistantChats.id, at: assistantChats.lastAt, merchantName: merchants.name })
    .from(assistantChats)
    .innerJoin(merchants, eq(merchants.id, assistantChats.merchantId))
    .where(inArray(assistantChats.id, ids))
    .orderBy(desc(assistantChats.lastAt));
  const said = await tx
    .select()
    .from(assistantMessages)
    .where(and(inArray(assistantMessages.chatId, ids), eq(assistantMessages.isUnanswered, false)))
    .orderBy(asc(assistantMessages.id));
  return chats.map(({ id, at, merchantName }) => ({
    ...{ id, merchantName, kind: "chat", at: at.toISOString() },
    lines: said
      .filter(({ chatId }) => chatId === id)
      .map(({ isMine, text }) => ({ isAssistant: !isMine, text })),
  }));
}

async function readingsShown(tx: Tx, ids: number[]): Promise<AssistantReview[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ reading: ticketReadings, text: tickets.text, merchantName: merchants.name })
    .from(ticketReadings)
    .innerJoin(tickets, eq(tickets.id, ticketReadings.ticketId))
    .leftJoin(merchants, eq(merchants.id, tickets.merchantId))
    .where(inArray(ticketReadings.ticketId, ids))
    .orderBy(desc(ticketReadings.at));
  return rows.map(({ reading, text, merchantName }) => ({
    ...{ id: reading.ticketId, merchantName, kind: "ticket", at: reading.at.toISOString() },
    lines: [
      { isAssistant: false, text },
      ...[reading.summary, reading.sent ?? reading.reply].flatMap((line) =>
        line ? [{ isAssistant: true, text: line }] : [],
      ),
    ],
  }));
}
