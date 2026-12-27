/**
 * ما يعمل وحده مع أنظمة الشركات: نرسل ما دخل قوائمها، ونقرأ أخبارها، ونسأل عما سكتت عنه.
 * نظام متعطل لا يوقف المخزن: ما ينتظره يُعاد بفواصل تطول، والقائمة تُطبع وتُسلَّم بالورق.
 */
import { retryAfterMinutes } from "@dahab/shared";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Config } from "../../../config.ts";
import { type Db, onlyRow, type Tx } from "../../../db/client.ts";
import { areas, carrierParcels, carriers, shipments } from "../../../db/schema/index.ts";
import { decryptSecret } from "../../../lib/crypto.ts";
import {
  type CarrierRecord,
  carrierOf,
  lockParcel,
  saveCarrier,
  saveParcel,
  saveTheirNumber,
} from "../carrier-file.ts";
import type { CarrierNews, NewsReader } from "../carrier-news.ts";
import { type Connector, LinkRefused, type OutgoingParcel } from "./connector.ts";
import { CONNECTORS } from "./systems.ts";

const SENT_AT_ONCE = 50;
const ASKED_AT_ONCE = 100;
/** صفحات الأخبار في الدورة الواحدة. الباقي في التي بعدها */
const PAGES = 10;
const LAST_WAIT = 1440;
/** من أخذها ولم يكتب نتيجتها توقف سيرفره، فيأخذها غيره */
const LEASE = sql`now() + interval '5 minutes'`;

export type LinkConfig = Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL" | "TRAINING">;
type Job = Pick<typeof carrierParcels.$inferSelect, "id" | "carrierId" | "tries">;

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
        .where(and(eq(carriers.link, "api"), isNotNull(carriers.startedAt)))
        .orderBy(carriers.merchantId);
      return Promise.all(rows.map(({ id }) => carrierOf(tx, id)));
    });
    return records.flatMap((carrier) => {
      const connector = this.connectorOf(carrier);
      return connector ? [{ carrier, connector }] : [];
    });
  }

  async send(): Promise<void> {
    const jobs = await this.#db.asSystem(takeJobs);
    const byCarrier = Map.groupBy(jobs, ({ carrierId }) => carrierId);
    await Promise.all(
      [...byCarrier].map(async ([carrierId, mine]) => {
        const carrier = await this.#db.asSystem((tx) => carrierOf(tx, carrierId));
        const connector = this.connectorOf(carrier);
        if (!connector) return;
        for (const job of mine) await this.#sendOne(connector, job);
      }),
    );
  }

  async #sendOne(connector: Connector, job: Job): Promise<void> {
    const { parcel, what } = await this.#db.asSystem((tx) => outgoing(tx, job.id));
    try {
      if (parcel.status === "removed") {
        if (parcel.number) await connector.cancel(parcel.number);
        await this.#db.asSystem((tx) => saveParcel(tx, job.id, { nextTryAt: null }));
      } else {
        const number = parcel.number ?? (await connector.send(what));
        await this.#db.asSystem((tx) => saveSent(tx, job.id, number));
      }
      await this.#noteLink(job.carrierId, null);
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
      if (!isFinal) await this.#noteLink(job.carrierId, sendError);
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
        );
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
async function takeJobs(tx: Tx): Promise<Job[]> {
  const { rows } = await tx.execute<{ id: number; carrier_id: number; tries: number }>(sql`
    update carrier_parcels set tries = tries + 1, next_try_at = ${LEASE}
    where id in (
      select id from carrier_parcels where next_try_at <= now()
      order by next_try_at limit ${SENT_AT_ONCE} for update skip locked
    )
    returning id, carrier_id, tries`);
  return rows.map(({ id, carrier_id: carrierId, tries }) => ({ id, carrierId, tries }));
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
  const what: OutgoingParcel = {
    ...{ number: row.number, recipientName: row.recipientName, areaName },
    ...{ phone: row.recipientPhone, phone2: row.recipientPhone2, governorate: row.governorate },
    ...{ address: row.address, codAmount: row.codAmount, declaredValue: row.declaredValue },
    ...{ pieces: row.pieces, description: row.description, notes: row.notes },
    allowOpen: row.allowOpen,
  };
  return { parcel, what };
}

/** التدريب لا يتصل بشركة حقيقية: يعطي رقماً، ونتائجها يسجلها المتدرب */
const REHEARSAL: Connector = {
  send: async ({ number }) => `TR-${number}`,
  cancel: async () => {},
  read: async () => null,
  news: async (cursor) => ({ items: [], cursor, hasMore: false }),
};
