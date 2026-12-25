/** بطاقة الزبون: البحث يعيد المنطقة فقط، والموافقة عليه تعيد العنوان مرة واحدة */
import {
  type CustomerAddress,
  type CustomerLookup,
  type customerLookupBody,
  type Governorate,
  maskPhone,
  withoutPhones,
} from "@dahab/shared";
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, customerLookups, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { type Limits, readLimits } from "./lookup-limits.ts";

/** الاسم والعنوان معاً، لأن أكثر من شخص قد يستعمل الرقم نفسه */
const MOST_ADDRESSES = 5;
const ACCEPT_WITHIN = sql`interval '10 minutes'`;
/** شحنة تُحفظ بعد هذه المدة لا تُنسب إلى البحث */
const USED_WITHIN = sql`interval '1 day'`;

type Input = z.output<typeof customerLookupBody>;
type Found = CustomerAddress & { areaName: string | null };

export class CustomerCardService {
  readonly #db: Db;
  readonly #key: Buffer;

  constructor(db: Db, key: Buffer) {
    this.#db = db;
    this.#key = key;
  }

  look(actor: Actor, { merchantId, phone }: Input, meta: RequestMeta): Promise<CustomerLookup> {
    return this.#db.asActor(actor, async (tx) => {
      const [merchant] = await tx
        .select({ name: merchants.name })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), merchantsInScope(actor)));
      if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");

      const limits = await readLimits(tx, actor.id, merchantId);
      const limited = { id: null, outcome: "limited", suggestion: null } as const;
      if (!limits.canSearch) return limited;
      const [own] = await this.#ownAddresses(tx, merchantId, phone);
      if (!own && !limits.canSearchStrangers) return limited;

      const { outcome, found } = own
        ? ({ outcome: "own", found: own } as const)
        : await this.#otherAddress(tx, phone, limits);
      const lookup = onlyRow(
        await tx
          .insert(customerLookups)
          .values({
            actorId: actor.id,
            merchantId,
            maskedPhone: maskPhone(phone),
            phoneFingerprint: this.#fingerprint(phone),
            source: outcome === "paused" ? "none" : outcome,
          })
          .returning({ id: customerLookups.id }),
      );
      if (limits.nextAlerts) {
        await writeAudit(tx, meta, {
          actor,
          action: "customer.many_unused_lookups",
          entity: { id: merchantId, label: merchant.name },
          regionId: actor.regionId,
          branchId: actor.branchId,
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
      };
    });
  }

  /** الأحدث أولاً. لزبون مسجل عند تاجر آخر عنوان واحد بلا اسم */
  async accept(
    actor: Actor,
    lookupId: string,
    { merchantId, phone }: Input,
    meta: RequestMeta,
  ): Promise<CustomerAddress[]> {
    const addresses = await this.#db.asActor(actor, async (tx) => {
      const limits = await readLimits(tx, actor.id, merchantId);
      const [accepted] = await tx
        .update(customerLookups)
        .set({ acceptedAt: new Date() })
        .where(
          and(
            eq(customerLookups.id, lookupId),
            eq(customerLookups.actorId, actor.id),
            eq(customerLookups.merchantId, merchantId),
            eq(customerLookups.phoneFingerprint, this.#fingerprint(phone)),
            ne(customerLookups.source, "none"),
            isNull(customerLookups.acceptedAt),
            gt(customerLookups.at, sql`now() - ${ACCEPT_WITHIN}`),
          ),
        )
        .returning({ source: customerLookups.source });
      if (!accepted) {
        await writeAudit(tx, meta, {
          actor,
          action: "customer.address_refused",
          entity: { id: merchantId, label: maskPhone(phone) },
          regionId: actor.regionId,
          branchId: actor.branchId,
        });
        return null;
      }
      if (accepted.source === "own") return this.#ownAddresses(tx, merchantId, phone);
      const { outcome, found } = await this.#otherAddress(tx, phone, limits);
      if (outcome === "paused") {
        throw new AppError(429, "sharing_paused", "توقف اقتراح العنوان اليوم. اكتبه بيدك");
      }
      return found ? [found] : [];
    });
    // الرفض يُرمى بعد المعاملة، حتى يبقى سطره في السجل
    if (!addresses) {
      throw new AppError(409, "lookup_expired", "انتهى وقت الاقتراح. اكتب الرقم مرة ثانية");
    }
    return addresses;
  }

  /** البحث الذي تبعته شحنة لا يُحسب بلا فائدة */
  async linkShipment(tx: Tx, { type, actor, after }: ShipmentHappening): Promise<void> {
    if (type !== "create" || !actor) return;
    await tx
      .update(customerLookups)
      .set({ shipmentId: after.id })
      .where(
        and(
          eq(customerLookups.actorId, actor.id),
          eq(customerLookups.merchantId, after.merchantId),
          eq(customerLookups.phoneFingerprint, this.#fingerprint(after.recipientPhone)),
          isNull(customerLookups.shipmentId),
          gt(customerLookups.at, sql`now() - ${USED_WITHIN}`),
        ),
      );
  }

  #fingerprint = (phone: string) => fingerprint(`customer-phone:${phone}`, this.#key);

  /** زبائن التاجر، من شحناته التي خرجت من فروع نطاق المستخدم */
  async #ownAddresses(tx: Tx, merchantId: number, phone: string): Promise<Found[]> {
    const { rows } = await tx.execute<Found>(sql`
      select c.name, c.phone2, c.governorate, c.address, c.delivered_at is not null as "wasDelivered",
        a.id as "areaId", a.name as "areaName"
      from customer_addresses(${phone}, ${merchantId}::int) c
      left join ${areas} a on a.id = c.area_id and a.is_active and a.governorate = c.governorate
      limit ${MOST_ADDRESSES}`);
    return rows;
  }

  /** زبون مسجل عند تاجر آخر: العنوان وحده */
  async #otherAddress(
    tx: Tx,
    phone: string,
    limits: Limits,
  ): Promise<{ outcome: "shared" | "none" | "paused"; found?: Found }> {
    if (!limits.sharesAddresses) return { outcome: "none" };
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
