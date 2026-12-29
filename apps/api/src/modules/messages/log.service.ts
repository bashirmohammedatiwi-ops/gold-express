/** سجل ما كُتب للهواتف: ما خرج، وما لم يخرج ولماذا، وإعادة ما فشل اليوم */
import {
  MESSAGE_HOURS,
  type MessagesState,
  maskPhone,
  normalizeIraqiMobile,
  type PhoneMessage,
  type PhoneMessageListQuery,
} from "@dahab/shared";
import { and, desc, eq, gt, gte, lt, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { merchants, messageDays, phoneMessages, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { messagesReach } from "../../lib/messages.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { isModuleOnFor } from "../../lib/switches.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { type MessageConfig, messagesAreOff, PHONE_MESSAGES } from "./phone-switch.ts";

const IS_FRESH = gt(phoneMessages.createdAt, sql`now() - make_interval(hours => ${MESSAGE_HOURS})`);
const MAY_RETRY = and(eq(phoneMessages.status, "failed"), IS_FRESH);

export class MessageLogService {
  readonly #db: Db;
  readonly #config: MessageConfig;

  constructor(db: Db, config: MessageConfig) {
    this.#db = db;
    this.#config = config;
  }

  state(actor: Actor): Promise<MessagesState> {
    return this.#db.asActor(actor, async (tx) => {
      const { rules } = await workplaceOf(tx, actor.branchId);
      const here = inBranches(actor, phoneMessages.branchId);
      const [month] = await tx
        .select({
          sent: sql<number>`coalesce(sum(${messageDays.sent}), 0)::int`,
          parts: sql<number>`coalesce(sum(${messageDays.parts}), 0)::int`,
        })
        .from(messageDays)
        .where(
          and(
            gte(messageDays.day, sql`date_trunc('month', now() at time zone 'Asia/Baghdad')::date`),
            inBranches(actor, messageDays.branchId),
          ),
        );
      return {
        isOn: await isModuleOnFor(tx, PHONE_MESSAGES, actor),
        hasProvider: messagesReach(this.#config),
        price: rules.messagePrice || null,
        ...{ from: rules.messagesFrom, until: rules.messagesUntil },
        waiting: await tx.$count(phoneMessages, and(eq(phoneMessages.status, "waiting"), here)),
        mayRetry: await tx.$count(phoneMessages, and(MAY_RETRY, here)),
        month: month ?? { sent: 0, parts: 0 },
      };
    });
  }

  list(
    actor: Actor,
    { status, q, announcementId, cursor }: PhoneMessageListQuery,
    limit = PAGE,
  ): Promise<{ items: PhoneMessage[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          message: phoneMessages,
          shipmentNumber: shipments.number,
          merchantName: merchants.name,
          branchName: branchNameOf(phoneMessages.branchId),
          mayRetry: sql<boolean>`${MAY_RETRY}`,
        })
        .from(phoneMessages)
        .leftJoin(shipments, eq(shipments.id, phoneMessages.shipmentId))
        .leftJoin(merchants, eq(merchants.id, phoneMessages.merchantId))
        .where(
          and(
            inBranches(actor, phoneMessages.branchId),
            status && eq(phoneMessages.status, status),
            announcementId ? eq(phoneMessages.announcementId, announcementId) : undefined,
            q ? await isAbout(tx, q) : undefined,
            cursor ? lt(phoneMessages.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(phoneMessages.id))
        .limit(limit + 1);
      return pageOf(
        rows.map(({ message, ...row }) => toMessage(message, row)),
        ({ id }) => id,
        limit,
      );
    });
  }

  /** ما فشل اليوم وحده: خبر الأمس يضلل من يقرؤه */
  retry(actor: Actor, id: number | null, meta: RequestMeta): Promise<number> {
    return this.#db.asActor(actor, async (tx) => {
      if (!messagesReach(this.#config) || !(await isModuleOnFor(tx, PHONE_MESSAGES, actor))) {
        throw messagesAreOff();
      }
      const here = inBranches(actor, phoneMessages.branchId);
      if (id !== null) await assertHere(tx, and(eq(phoneMessages.id, id), here));
      const { rowCount } = await tx
        .update(phoneMessages)
        .set({ status: "waiting", reason: null, attempts: 0, nextAt: sql`now()` })
        .where(and(MAY_RETRY, here, id === null ? undefined : eq(phoneMessages.id, id)));
      const count = rowCount ?? 0;
      if (count === 0) {
        throw new AppError(409, "nothing_to_retry", "لا رسالة فشلت خلال اليوم لتُعاد. حدّث الصفحة");
      }
      await writeAudit(tx, meta, {
        ...{ actor, action: "message.retried", branchId: actor.branchId },
        ...(id !== null && { entity: { id, label: "رسالة واحدة" } }),
        after: { rows: count },
      });
      return count;
    });
  }
}

async function assertHere(tx: Tx, where: SQL | undefined): Promise<void> {
  if ((await tx.$count(phoneMessages, where)) === 0) throw notFound("الرسالة");
}

/** هاتف كامل أو رقم شحنة. غيرهما لا يُبحث به، فلا يُقرأ السجل كله */
async function isAbout(tx: Tx, q: string): Promise<SQL> {
  const phone = normalizeIraqiMobile(q);
  if (phone) return eq(phoneMessages.phone, phone);
  const [shipment] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(eq(shipments.number, q));
  return shipment ? eq(phoneMessages.shipmentId, shipment.id) : sql`false`;
}

type Named = Pick<PhoneMessage, "shipmentNumber" | "merchantName" | "branchName" | "mayRetry">;
/** صفحة الزبون فيها المبلغ، ومن يعدّ النقد لا يراه قبل العدّ. ففي السجل مكان الرابط لا الرابط */
const LINK = /https?:\/\/\S+/;
const readable = ({ moment, text }: typeof phoneMessages.$inferSelect): string =>
  moment === null ? text : text.replace(LINK, "{رابط المتابعة}");

const toMessage = (row: typeof phoneMessages.$inferSelect, named: Named): PhoneMessage => ({
  ...named,
  ...{ id: row.id, moment: row.moment, phone: maskPhone(row.phone) },
  ...{ text: readable(row), parts: row.parts, status: row.status, reason: row.reason },
  createdAt: row.createdAt.toISOString(),
  nextAt: row.status === "waiting" ? row.nextAt.toISOString() : null,
  sentAt: row.status === "sent" ? (row.sentAt?.toISOString() ?? null) : null,
});
