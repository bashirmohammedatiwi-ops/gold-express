/**
 * إعلان الإدارة لتجار كثيرين: يعدّه موظف ويرى كم سيصلهم، ويوافق عليه غيره فيخرج.
 * يصل تطبيق التاجر دائماً. ورسالة الهاتف إذا طُلبت وكانت الرسائل تعمل.
 */
import {
  type Announcement,
  type AnnouncementBody,
  type AudienceBody,
  type AudienceCount,
  type decisionBody,
  MESSAGE_DAYS,
  NOTICE_DAYS,
  nextAllowed,
  smsParts,
  type WaitingAnnouncement,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  announcements,
  branches,
  merchantMembers,
  merchants,
  notices,
  phoneMessages,
  regions,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { messagesReach } from "../../lib/messages.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { isModuleOnFor } from "../../lib/switches.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { chosen, IS_READER, phonesOf, placed, reachOf } from "./audience.ts";
import { type MessageConfig, messagesAreOff, PHONE_MESSAGES } from "./phone-switch.ts";

type Row = typeof announcements.$inferSelect;

export class AnnouncementsService {
  readonly #db: Db;
  readonly #config: MessageConfig;

  constructor(db: Db, config: MessageConfig) {
    this.#db = db;
    this.#config = config;
  }

  /** كم سيصلهم، قبل أن يُكتب شيء */
  reach(actor: Actor, body: AudienceBody): Promise<AudienceCount> {
    return this.#db.asActor(actor, async (tx) => reachOf(tx, await placed(tx, actor, body)));
  }

  prepare(actor: Actor, body: AnnouncementBody, meta: RequestMeta): Promise<number> {
    return this.#db.asActor(actor, async (tx) => {
      const target = await placed(tx, actor, body);
      if (target.byPhone) await this.#assertPhones(tx, actor);
      const { merchants: count } = await reachOf(tx, target);
      if (count === 0) throw invalidField("audience", "لا تاجر في هذا الاختيار. غيّره");
      const { title, text } = body;
      const rows = await tx
        .insert(announcements)
        .values({
          ...{ ...target, title, text },
          ...{ preparedBy: actor.id, preparedByName: actor.fullName },
        })
        .returning({ id: announcements.id });
      const { id } = onlyRow(rows);
      await writeAudit(tx, meta, {
        ...about(actor, { ...target, id, title }),
        action: "announcement.prepared",
        after: { text, rows: count },
      });
      return id;
    });
  }

  /** من أعدّه يسحبه ولا يوافق عليه. وبعد الموافقة وصل الناس، فلا يُسحب */
  decide(
    actor: Actor,
    id: number,
    { approve, note }: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(announcements)
        .where(eq(announcements.id, id))
        .for("update");
      if (!row) throw notFound("الإعلان");
      const isMine = row.preparedBy === actor.id;
      if (row.status !== "waiting") {
        throw new AppError(409, "already_decided", "سبق البت في هذا الإعلان");
      }
      if (approve && isMine) throw forbidden("من أعدّ الإعلان لا يوافق عليه");
      if (!approve && !isMine && note === null) throw invalidField("note", "اكتب سبب الرفض");
      if (approve && row.byPhone) await this.#assertPhones(tx, actor);
      const reached = approve ? await send(tx, row) : null;
      await tx
        .update(announcements)
        .set({
          ...{ status: approve ? "approved" : "refused", note, ...reached },
          ...{ decidedBy: actor.id, decidedByName: actor.fullName, decidedAt: new Date() },
        })
        .where(eq(announcements.id, id));
      await writeAudit(tx, meta, {
        ...about(actor, row),
        action: approve ? "announcement.approved" : "announcement.refused",
        after: { note, ...(reached && { rows: reached.merchants }) },
      });
    });
  }

  list(actor: Actor, cursor?: number, limit = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ row: announcements, branch: branches.name, region: regions.name })
        .from(announcements)
        .leftJoin(branches, eq(branches.id, announcements.branchId))
        .leftJoin(regions, eq(regions.id, announcements.regionId))
        .where(cursor ? lt(announcements.id, cursor) : undefined)
        .orderBy(desc(announcements.id))
        .limit(limit + 1);
      const { items, nextCursor } = pageOf(rows, ({ row }) => row.id, limit);
      const views: Announcement[] = [];
      for (const { row, branch, region } of items) {
        views.push(await toAnnouncement(tx, actor, row, branch ?? region));
      }
      return { items: views, nextCursor };
    });
  }

  waiting(actor: Actor): Promise<WaitingAnnouncement[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          ...{ id: announcements.id, title: announcements.title },
          preparedBy: announcements.preparedBy,
        })
        .from(announcements)
        .where(eq(announcements.status, "waiting"))
        .orderBy(asc(announcements.id));
      return rows.map(({ preparedBy, ...row }) => ({ ...row, isMine: preparedBy === actor.id }));
    });
  }

  async #assertPhones(tx: Tx, actor: Actor): Promise<void> {
    if (!messagesReach(this.#config) || !(await isModuleOnFor(tx, PHONE_MESSAGES, actor))) {
      throw messagesAreOff();
    }
  }
}

const about = (actor: Actor, row: Pick<Row, "id" | "title" | "regionId" | "branchId">) => ({
  actor,
  entity: { id: row.id, label: row.title },
  ...{ regionId: row.regionId, branchId: row.branchId },
});

/** في ساعات الإرسال، ولو وافق عليه ليلاً: التنبيه يرن به الهاتف كالرسالة */
const send = (tx: Tx, row: Row): Promise<AudienceCount> =>
  elevated(tx, async () => {
    const { rules } = await workplaceOf(tx, row.branchId);
    const at = nextAllowed(new Date(), { from: rules.messagesFrom, until: rules.messagesUntil });
    const { title, text } = row;
    const people = await tx.execute(sql`
      insert into ${notices} (member_id, merchant_id, kind, about, data, at)
      select ${merchantMembers.id}, ${merchantMembers.merchantId}, 'announcement', ${String(row.id)},
        ${JSON.stringify({ title, text })}::jsonb, ${at.toISOString()}::timestamptz
      from ${merchantMembers} join ${merchants} on ${merchants.id} = ${merchantMembers.merchantId}
      where ${and(IS_READER, chosen(row))}`);
    const sms = `${title}\n${text}`;
    const phones = row.byPhone ? await phonesOf(tx, row) : [];
    for (let i = 0; i < phones.length; i += INSERT_AT_ONCE) {
      await tx.insert(phoneMessages).values(
        phones.slice(i, i + INSERT_AT_ONCE).map((phone) => ({
          ...{ ...phone, announcementId: row.id, text: sms, parts: smsParts(sms) },
        })),
      );
    }
    return {
      merchants: await tx.$count(merchants, chosen(row)),
      people: people.rowCount ?? 0,
      phones: phones.length,
    };
  });
const INSERT_AT_ONCE = 1000;

async function toAnnouncement(
  tx: Tx,
  actor: Actor,
  row: Row,
  placeName: string | null,
): Promise<Announcement> {
  const { merchants: count, people, phones } = row;
  const isSent = count !== null && people !== null && phones !== null;
  const names =
    row.merchantIds.length === 0
      ? []
      : await tx
          .select({ name: merchants.name })
          .from(merchants)
          .where(inArray(merchants.id, row.merchantIds))
          .orderBy(asc(merchants.name));
  return {
    ...{ id: row.id, title: row.title, text: row.text, audience: row.audience, placeName },
    merchantNames: names.map(({ name }) => name),
    ...{ byPhone: row.byPhone, status: row.status, note: row.note },
    ...{ preparedByName: row.preparedByName, preparedAt: row.preparedAt.toISOString() },
    ...{ decidedByName: row.decidedByName, decidedAt: row.decidedAt?.toISOString() ?? null },
    isMine: row.preparedBy === actor.id,
    reach: isSent
      ? { merchants: count, people, phones }
      : row.status === "waiting"
        ? await reachOf(tx, row)
        : null,
    ...(await resultOf(tx, row)),
  };
}

const isWithin = (at: Date | null, days: number) =>
  at !== null && Date.now() - at.getTime() < days * 86_400_000;

/** ما حُذف من التنبيهات والسجل لا يُقال عنه «قرأه الجميع» */
async function resultOf(tx: Tx, row: Row): Promise<Pick<Announcement, "read" | "sms">> {
  if (row.status !== "approved") return { read: null, sms: null };
  return elevated(tx, async () => {
    const isUnread = and(
      ...[eq(notices.kind, "announcement"), eq(notices.about, String(row.id))],
      isNull(notices.readAt),
    );
    const [sms] =
      row.byPhone && isWithin(row.decidedAt, MESSAGE_DAYS)
        ? await tx
            .select({
              sent: sql<number>`count(*) filter (where ${phoneMessages.status} = 'sent')::int`,
              failed: sql<number>`count(*) filter (where ${phoneMessages.status} = 'failed')::int`,
            })
            .from(phoneMessages)
            .where(eq(phoneMessages.announcementId, row.id))
        : [];
    return {
      read: isWithin(row.decidedAt, NOTICE_DAYS)
        ? (row.people ?? 0) - (await tx.$count(notices, isUnread))
        : null,
      sms: sms ?? null,
    };
  });
}
