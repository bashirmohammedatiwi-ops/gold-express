/**
 * ما يعمل وحده مع أنظمة الشركات: نرسل ما دخل قوائمها، ونقرأ أخبارها، ونسأل عما سكتت عنه.
 * نظام متعطل لا يوقف المخزن: ما ينتظره يُعاد بفواصل تطول، والقائمة تُطبع وتُسلَّم بالورق.
 */
import { retryAfterMinutes } from "@dahab/shared";
import { and, desc, eq, isNotNull, lt, ne, sql } from "drizzle-orm";
import type { Config } from "../../../config.ts";
import { type Db, onlyRow, type Tx } from "../../../db/client.ts";
import { areas, carrierParcels, carriers, shipments } from "../../../db/schema/index.ts";
import { decryptSecret } from "../../../lib/crypto.ts";
import {
  type CarrierRecord,
  carrierOf,
  carriersOf,
  lockParcel,
  saveCarrier,
  saveParcel,
  saveTheirNumber,
} from "../carrier-file.ts";
import type { CarrierNews, NewsReader } from "../carrier-news.ts";
import { type Connector, LinkRefused, type OutgoingParcel } from "./connector.ts";
import { CONNECTORS } from "./systems.ts";

/** طلبات معاً إلى نظام الشركة الواحدة */
const SENT_AT_ONCE = 5;
/** قبل الدورة التالية. ما بقي يُرسل فيها */
const SENDING_MS = 45_000;
const ASKED_AT_ONCE = 100;
/** صفحات الأخبار في الدورة الواحدة. الباقي في التي بعدها */
const PAGES = 10;
const LAST_WAIT = 1440;
/** من أخذها ولم يكتب نتيجتها توقف سيرفره، فيأخذها غيره */
const LEASE = sql`now() + interval '5 minutes'`;

export type LinkConfig = Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL" | "TRAINING">;
type Job = Pick<typeof carrierParcels.$inferSelect, "id" | "tries">;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : "تعذر الاتصال");

export class CarrierLink {
  readonly #db: Db;
  readonly #config: LinkConfig;
  readonly #news: NewsReader;

  constructor(db: Db, config: LinkConfig, news: NewsReader) {
    this.#db = db;
    this.#config = config;
    this.#news = news;
  }

  /** null لمن لا نتصل بنظامه، أو لم يكتمل ربطه */
  connectorOf({ link, system, baseUrl, secret }: CarrierRecord): Connector | null {
    if (this.#config.TRAINING) return REHEARSAL;
    if (link !== "api" || !system || !baseUrl || !secret) return null;
    return CONNECTORS[system]({
      baseUrl,
      secret: decryptSecret(secret, this.#config.SECRETS_KEYS),
      allowLocal: this.#config.WEBHOOKS_LOCAL,
    });
  }

  /** الشركات التي نقرأ منها. التي أُوقفت عن الجديد ما زال عندها ما يُقرأ */
  async linked(): Promise<{ carrier: CarrierRecord; connector: Connector }[]> {
    if (this.#config.TRAINING) return [];
    const records = await this.#db.asSystem(async (tx) => {
      const rows = await tx
        .select({ id: carriers.merchantId })
        .from(carriers)
        .where(and(eq(carriers.link, "api"), isNotNull(carriers.startedAt)));
      return carriersOf(
        tx,
        rows.map(({ id }) => id),
      );
    });
    return records.flatMap((carrier) => {
      const connector = this.connectorOf(carrier);
      return connector ? [{ carrier, connector }] : [];
    });
  }

  /** كل شركة وحدها، حتى يفرغ ما ينتظرها */
  async send(): Promise<void> {
    const until = Date.now() + SENDING_MS;
    const waiting = await this.#db.asSystem(waitingToSend);
    await Promise.all(waiting.map((id) => this.#sendTo(id, until)));
  }

  /** أول انقطاع يوقف دورتها، فلا ينتظر كل طلب مهلته أمام نظام متعطل */
  async #sendTo(carrierId: number, until: number): Promise<void> {
    const carrier = await this.#db.asSystem((tx) => carrierOf(tx, carrierId));
    const connector = this.connectorOf(carrier);
    if (!connector) return;
    let isUp = true;
    const sender = async () => {
      while (isUp && Date.now() < until) {
        const job = await this.#db.asSystem((tx) => takeJob(tx, carrierId));
        if (!job) return;
        const linkError = await this.#sendOne(connector, job);
        isUp &&= linkError === null;
        await this.#noteLink(carrierId, linkError);
      }
    };
    await Promise.all(Array.from({ length: SENT_AT_ONCE }, sender));
  }

  /** null إذا أجاب نظامها، ولو رفضها */
  async #sendOne(connector: Connector, job: Job): Promise<string | null> {
    const { parcel, what } = await this.#db.asSystem((tx) => outgoing(tx, job.id));
    try {
      if (parcel.status === "removed") {
        if (parcel.number) await connector.cancel(parcel.number);
        await this.#db.asSystem((tx) => saveParcel(tx, job.id, { nextTryAt: null }));
      } else {
        const number = parcel.number ?? (await connector.send(what));
        await this.#db.asSystem((tx) => saveSent(tx, job.id, number));
      }
      return null;
    } catch (error) {
      const sendError = reasonOf(error);
      const isFinal = error instanceof LinkRefused;
      const minutes = retryAfterMinutes(job.tries) ?? LAST_WAIT;
      await this.#db.asSystem((tx) =>
        saveParcel(tx, job.id, {
          sendError,
          nextTryAt: isFinal ? null : new Date(Date.now() + minutes * 60_000),
        }),
      );
      return isFinal ? null : sendError;
    }
  }

  async readNews(): Promise<void> {
    await this.#each(async (carrier, connector) => {
      let { newsCursor: cursor } = carrier;
      for (let page = 0; page < PAGES; page++) {
        const { items, cursor: next, hasMore } = await connector.news(cursor);
        for (const { number, ...news } of items) await this.hear(carrier, number, news);
        // المؤشر بعد الأخبار: إذا توقف السيرفر قبله تُقرأ من جديد، ولا يُطبق خبر مرتين
        cursor = next ?? cursor;
        await this.#db.asSystem((tx) =>
          saveCarrier(tx, carrier.merchantId, { newsCursor: cursor, heardAt: new Date() }),
        );
        if (!hasMore) return;
      }
    });
  }

  /** يوم بلا خبر: نسأل نظامها عنها. جوابه نفسه لا يغير شيئاً، فتبقى لمن يتابع */
  async askSilent(): Promise<void> {
    await this.#each(async (carrier, connector) => {
      const silent = await this.#db.asSystem((tx) => takeSilent(tx, carrier.merchantId));
      for (const { number, lastCode } of silent) {
        const said = await connector.read(number);
        if (said && said.code !== lastCode) await this.hear(carrier, number, said);
      }
    });
  }

  async hear(carrier: CarrierRecord, number: string, news: CarrierNews): Promise<void> {
    await this.#db.asSystem(async (tx) => {
      const [parcel] = await tx
        .select({ id: carrierParcels.id })
        .from(carrierParcels)
        .where(
          and(eq(carrierParcels.carrierId, carrier.merchantId), eq(carrierParcels.number, number)),
        )
        // سطر أُخرج أو أُلغي لا يحجب الذي ما زال عندها
        .orderBy(sql`${carrierParcels.status} = 'removed'`, desc(carrierParcels.id))
        .limit(1);
      if (parcel) await this.#news.hear(tx, carrier, parcel.id, news);
    });
  }

  /** كل شركة وحدها، فلا يؤخر نظام متعطل غيره */
  async #each(run: (carrier: CarrierRecord, connector: Connector) => Promise<void>) {
    const all = await this.linked();
    await Promise.all(
      all.map(async ({ carrier, connector }) => {
        const failure = await run(carrier, connector).then(() => null, reasonOf);
        await this.#noteLink(carrier.merchantId, failure);
      }),
    );
  }

  async #noteLink(carrierId: number, linkError: string | null): Promise<void> {
    await this.#db.asSystem((tx) =>
      tx
        .update(carriers)
        .set({ linkError })
        .where(
          and(
            eq(carriers.merchantId, carrierId),
            sql`${carriers.linkError} is distinct from ${linkError}`,
          ),
        ),
    );
  }
}

/** سيرفران لا يأخذان الشحنة نفسها */
async function takeJob(tx: Tx, carrierId: number): Promise<Job | undefined> {
  const { rows } = await tx.execute<Pick<Job, "id" | "tries">>(sql`
    update carrier_parcels set tries = tries + 1, next_try_at = ${LEASE}
    where id = (
      select id from carrier_parcels where carrier_id = ${carrierId} and next_try_at <= now()
      order by next_try_at limit 1 for update skip locked
    )
    returning id, tries`);
  return rows[0];
}

async function waitingToSend(tx: Tx): Promise<number[]> {
  const rows = await tx
    .selectDistinct({ id: carrierParcels.carrierId })
    .from(carrierParcels)
    .where(sql`${carrierParcels.nextTryAt} <= now()`);
  return rows.map(({ id }) => id);
}

async function takeSilent(tx: Tx, carrierId: number) {
  const { rows } = await tx.execute<{ number: string; last_code: string | null }>(sql`
    update carrier_parcels set asked_at = now()
    where id in (
      select id from carrier_parcels
      where carrier_id = ${carrierId} and status = 'held' and number is not null
        and heard_at < now() - interval '1 day'
        and (asked_at is null or asked_at < now() - interval '1 day')
      order by heard_at limit ${ASKED_AT_ONCE} for update skip locked
    )
    returning number, last_code`);
  return rows.map(({ number, last_code: lastCode }) => ({ number, lastCode }));
}

/** وصل رقمها. وإذا أُخرجت من القائمة ونحن نرسلها تُلغى في الدورة القادمة */
async function saveSent(tx: Tx, id: number, number: string): Promise<void> {
  const { parcel, row } = await lockParcel(tx, id);
  const { carrierId } = parcel;
  const sameNumber = and(
    ...[eq(carrierParcels.carrierId, carrierId), eq(carrierParcels.number, number)],
    ne(carrierParcels.id, id),
  );
  if ((await tx.$count(carrierParcels, sameNumber)) > 0) {
    throw new LinkRefused("أعاد نظامها رقم شحنة أخرى أرسلناها من قبل");
  }
  const isGone = parcel.status === "removed";
  await saveParcel(tx, id, { number, sendError: null, nextTryAt: isGone ? new Date() : null });
  if (!isGone) await saveTheirNumber(tx, row.id, number);
}

async function outgoing(tx: Tx, id: number) {
  const { parcel, row, areaName } = onlyRow(
    await tx
      .select({ parcel: carrierParcels, row: shipments, areaName: areas.name })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(eq(carrierParcels.id, id)),
  );
  // أُخرجت من القائمة ثم عادت: بالرقم وحده يعيد نظامها الأولى التي ألغاها
  const before = await tx.$count(
    carrierParcels,
    and(
      eq(carrierParcels.shipmentId, row.id),
      eq(carrierParcels.carrierId, parcel.carrierId),
      lt(carrierParcels.id, id),
    ),
  );
  const what: OutgoingParcel = {
    reference: before === 0 ? row.number : `${row.number}-${before + 1}`,
    ...{ recipientName: row.recipientName, areaName },
    ...{ phone: row.recipientPhone, phone2: row.recipientPhone2, governorate: row.governorate },
    ...{ address: row.address, codAmount: row.codAmount, declaredValue: row.declaredValue },
    ...{ pieces: row.pieces, description: row.description, notes: row.notes },
    allowOpen: row.allowOpen,
  };
  return { parcel, what };
}

/** التدريب لا يتصل بشركة حقيقية: يعطي رقماً، ونتائجها يسجلها المتدرب */
const REHEARSAL: Connector = {
  send: async ({ reference }) => `TR-${reference}`,
  cancel: async () => {},
  read: async () => null,
  news: async (cursor) => ({ items: [], cursor, hasMore: false }),
  statement: () => Promise.reject(new Error("نسخة التدريب لا تتصل بأحد. ارفع كشفاً في ملف")),
  line: async () => null,
};
