/** بطاقة الزبون: البحث يعيد المنطقة فقط، والموافقة عليه تعيد العنوان مرة واحدة */
import {
  type CustomerAddress,
  type CustomerHistory,
  type CustomerLookup,
  type CustomerScore,
  type customerLookupBody,
  type Governorate,
  maskPhone,
  scoreOf,
  withoutPhones,
} from "@dahab/shared";
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, customerLookups } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { type Asker, isBy } from "./asker.ts";
import { type CardRules, isStoppedFor, rulesFor } from "./card-rules.ts";
import { holdLimits, type Limits } from "./lookup-limits.ts";
import type { PhoneMarks } from "./phone-marks.ts";

/** الاسم والعنوان معاً، لأن أكثر من شخص قد يستعمل الرقم نفسه */
const MOST_ADDRESSES = 5;
const ACCEPT_WITHIN = sql`interval '10 minutes'`;
/** شحنة تُحفظ بعد هذه المدة لا تُنسب إلى البحث */
const USED_WITHIN = sql`interval '1 day'`;

type Input = z.output<typeof customerLookupBody>;
type Found = CustomerAddress & { areaName: string | null };

export class CustomerCardService {
  readonly #db: Db;
  readonly #marks: PhoneMarks;

  constructor(db: Db, marks: PhoneMarks) {
    this.#db = db;
    this.#marks = marks;
  }

  look(asker: Asker, { merchantId, phone }: Input, meta: RequestMeta): Promise<CustomerLookup> {
    return asker.run(this.#db, async (tx) => {
      const merchantName = await asker.merchantName(tx, merchantId);
      const limits = await holdLimits(tx, asker, merchantId);
      const limited = { id: null, outcome: "limited", suggestion: null, score: null } as const;
      if (!limits.canSearch || (await isStoppedFor(tx, merchantId))) return limited;
      const rules = await rulesFor(tx, merchantId, this.#marks.every(phone));
      const [own] = await this.#ownAddresses(tx, merchantId, phone, rules);
      if (!own && !limits.canSearchStrangers) return limited;

      const { outcome, found } = own
        ? ({ outcome: "own", found: own } as const)
        : await this.#otherAddress(tx, phone, limits, rules);
      const lookup = onlyRow(
        await tx
          .insert(customerLookups)
          .values({
            ...asker.by,
            merchantId,
            maskedPhone: maskPhone(phone),
            phoneFingerprint: this.#marks.of(phone),
            source: outcome === "paused" ? "none" : outcome,
          })
          .returning({ id: customerLookups.id }),
      );
      if (limits.nextAlerts) {
        await writeAudit(tx, meta, {
          ...asker.signature,
          action: "customer.many_unused_lookups",
          entity: { id: merchantId, label: merchantName },
        });
      }
      return {
        id: lookup.id,
        outcome,
        suggestion: found
          ? {
              governorate: found.governorate,
              areaName: found.areaName,
              wasDelivered: found.wasDelivered,
            }
          : null,
        score: await this.#score(tx, merchantId, phone, limits, rules),
      };
    });
  }

  /** الأحدث أولاً. لزبون مسجل عند تاجر آخر عنوان واحد بلا اسم */
  async accept(
    asker: Asker,
    lookupId: string,
    { merchantId, phone }: Input,
    meta: RequestMeta,
  ): Promise<CustomerAddress[]> {
    const addresses = await asker.run(this.#db, async (tx) => {
      const limits = await holdLimits(tx, asker, merchantId);
      const rules = await rulesFor(tx, merchantId, this.#marks.every(phone));
      const isStopped = await isStoppedFor(tx, merchantId);
      const [accepted] = await tx
        .update(customerLookups)
        .set({ acceptedAt: new Date() })
        .where(
          and(
            eq(customerLookups.id, lookupId),
            isBy(asker.by),
            eq(customerLookups.merchantId, merchantId),
            eq(customerLookups.phoneFingerprint, this.#marks.of(phone)),
            isStopped ? sql`false` : undefined,
            ne(customerLookups.source, "none"),
            isNull(customerLookups.acceptedAt),
            gt(customerLookups.at, sql`now() - ${ACCEPT_WITHIN}`),
          ),
        )
        .returning({ source: customerLookups.source });
      if (!accepted) {
        await writeAudit(tx, meta, {
          ...asker.signature,
          action: "customer.address_refused",
          entity: { id: merchantId, label: maskPhone(phone) },
        });
        return null;
      }
      if (accepted.source === "own") return this.#ownAddresses(tx, merchantId, phone, rules);
      const { outcome, found } = await this.#otherAddress(tx, phone, limits, rules);
      if (outcome === "paused") {
        throw new AppError(429, "sharing_paused", "توقف اقتراح العنوان اليوم. اكتبه بيدك");
      }
      return found ? [found] : [];
    });
    // الرفض يُرمى بعد المعاملة، حتى يبقى سطره في السجل
    if (!addresses) {
      throw new AppError(
        409,
        "lookup_expired",
        "انتهى وقت الاقتراح. وافق مرة ثانية أو اكتب الرقم من جديد",
      );
    }
    return addresses;
  }

  /** البحث الذي تبعته شحنة لا يُحسب بلا فائدة */
  async linkShipment(tx: Tx, { type, actor, after }: ShipmentHappening): Promise<void> {
    const by = { actorId: actor?.id ?? null, memberId: after.createdByMember };
    if (type !== "create" || (by.actorId === null && by.memberId === null)) return;
    await tx
      .update(customerLookups)
      .set({ shipmentId: after.id })
      .where(
        and(
          isBy(by),
          eq(customerLookups.merchantId, after.merchantId),
          eq(customerLookups.phoneFingerprint, this.#marks.of(after.recipientPhone)),
          isNull(customerLookups.shipmentId),
          gt(customerLookups.at, sql`now() - ${USED_WITHIN}`),
        ),
      );
  }

  /** زبائن التاجر، من شحناته التي خرجت من فروع نطاق المستخدم */
  async #ownAddresses(
    tx: Tx,
    merchantId: number,
    phone: string,
    { removedAt }: CardRules,
  ): Promise<Found[]> {
    const { rows } = await tx.execute<Found>(sql`
      select c.name, c.phone2, c.governorate, c.address, c.delivered_at is not null as "wasDelivered",
        a.id as "areaId", a.name as "areaName"
      from customer_addresses(${phone}, ${merchantId}::int,
        ${removedAt?.toISOString() ?? null}::timestamptz) c
      left join ${areas} a on a.id = c.area_id and a.is_active and a.governorate = c.governorate
      limit ${MOST_ADDRESSES}`);
    return rows;
  }

  /** من كل التجار، إلا إذا حُصرت الدرجة بشحنات التاجر نفسه */
  async #score(
    tx: Tx,
    merchantId: number,
    phone: string,
    limits: Limits,
    { scoreFrom }: CardRules,
  ): Promise<CustomerScore> {
    const { rows } = await tx.execute<{ [K in keyof CustomerHistory]: CustomerHistory[K] }>(sql`
      select h.received, h.refused, h.unreached, h.received_weight::float8 as "receivedWeight",
        h.all_weight::float8 as "allWeight", h.is_one_sided as "isOneSided"
      from customer_history(${phone}, ${merchantId}::int, ${!limits.sharesScores}::boolean,
        ${scoreFrom?.toISOString() ?? null}::timestamptz) h`);
    return scoreOf(onlyRow(rows));
  }

  /** زبون مسجل عند تاجر آخر: العنوان وحده */
  async #otherAddress(
    tx: Tx,
    phone: string,
    limits: Limits,
    { hidesAddress, removedAt }: CardRules,
  ): Promise<{ outcome: "shared" | "none" | "paused"; found?: Found }> {
    // من حذفه التاجر من سجله لا يعود إليه باسم «مسجل عندنا»
    if (!limits.sharesAddresses || hidesAddress || removedAt) return { outcome: "none" };
    if (!limits.canShare) return { outcome: "paused" };
    const { rows } = await tx.execute<{
      governorate: Governorate;
      address: string;
      areaId: number | null;
      areaName: string | null;
    }>(sql`
      select c.governorate, c.address, a.id as "areaId", a.name as "areaName"
      from shared_address(${phone}) c
      left join ${areas} a on a.id = c.area_id and a.is_active and a.governorate = c.governorate`);
    const [row] = rows;
    if (!row) return { outcome: "none" };
    const address = withoutPhones(row.address);
    return {
      outcome: "shared",
      found: { ...row, address, name: null, phone2: null, wasDelivered: true },
    };
  }
}
