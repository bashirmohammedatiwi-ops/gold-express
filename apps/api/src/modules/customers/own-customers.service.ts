/** سجل زبائن التاجر من تطبيقه: نسخة في هاتفه لمن يعمل بلا إنترنت، وحذف زبون منه */
import { maskPhone, RECENT_CUSTOMERS, type RecentCustomer } from "@dahab/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { areas, customerRemovals, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { SignedMember } from "../../lib/member.ts";
import { isStoppedFor } from "./card-rules.ts";
import type { PhoneMarks } from "./phone-marks.ts";

/** أحدث شحنات تكفي لإيجاد آخر زبائنه، ولو تكرر أكثرهم */
const RECENT_SHIPMENTS = 1000;

/** زبون حذفه التاجر من سجله لا يعود بشحناته القديمة. أحدث منها يعيده */
export async function notRemoved<Row extends { phone: string; createdAt: Date }>(
  tx: Tx,
  marks: PhoneMarks,
  merchantId: number,
  rows: readonly Row[],
): Promise<Row[]> {
  const every = new Map(rows.map(({ phone }) => [phone, marks.every(phone)]));
  const removed = await tx
    .select()
    .from(customerRemovals)
    .where(
      and(
        eq(customerRemovals.merchantId, merchantId),
        inArray(customerRemovals.phoneFingerprint, [...every.values()].flat()),
      ),
    );
  return rows.filter(
    ({ phone, createdAt }) =>
      !removed.some(
        ({ phoneFingerprint, removedAt }) =>
          every.get(phone)?.includes(phoneFingerprint) && removedAt >= createdAt,
      ),
  );
}

export class OwnCustomersService {
  readonly #db: Db;
  readonly #marks: PhoneMarks;

  constructor(db: Db, marks: PhoneMarks) {
    this.#db = db;
    this.#marks = marks;
  }

  /**
   * عنوان فشل التوصيل بسببه لا يُقترح. ولا درجة هنا، فقد تتغير قبل أن يعود الاتصال.
   * ومع رقم شحنة: زبونها وحده، ولو لم يكن من آخر زبائنه.
   */
  recent(member: SignedMember, number?: string): Promise<RecentCustomer[]> {
    return this.#db.asMember(member, async (tx) => {
      const { merchantId } = member;
      if (await isStoppedFor(tx, merchantId)) return [];
      const last = tx
        .select()
        .from(shipments)
        .where(
          and(
            eq(shipments.merchantId, merchantId),
            number === undefined
              ? undefined
              : sql`${shipments.recipientPhone} = (select s.recipient_phone from shipments s
                  where s.number = ${number} and s.merchant_id = ${merchantId})`,
            sql`${shipments.status} <> 'cancelled' and ${shipments.addressFailedAt} is null
              and ${shipments.createdAt} > now() - interval '24 months'`,
          ),
        )
        .orderBy(sql`${shipments.id} desc`)
        .limit(RECENT_SHIPMENTS)
        .as("last");
      const newest = tx
        .selectDistinctOn([last.recipientPhone])
        .from(last)
        .orderBy(last.recipientPhone, sql`${last.id} desc`)
        .as("newest");
      const rows = await tx
        .select({
          id: newest.id,
          phone: newest.recipientPhone,
          name: newest.recipientName,
          phone2: newest.recipientPhone2,
          governorate: newest.governorate,
          areaId: areas.id,
          address: newest.address,
          status: newest.status,
          createdAt: newest.createdAt,
        })
        .from(newest)
        .leftJoin(
          areas,
          and(
            eq(areas.id, newest.areaId),
            eq(areas.isActive, true),
            eq(areas.governorate, newest.governorate),
          ),
        )
        .orderBy(sql`${newest.id} desc`)
        .limit(RECENT_CUSTOMERS);

      const kept = await notRemoved(tx, this.#marks, merchantId, rows);
      return kept.map(({ id: _, status, createdAt: __, ...customer }) => ({
        ...customer,
        wasDelivered: status === "delivered" || status === "partially_delivered",
      }));
    });
  }

  /** لا يقول إن كان الرقم في السجل، فالحذف نتيجته واحدة */
  remove(member: SignedMember, phone: string, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const removedAt = new Date();
      await tx
        .insert(customerRemovals)
        .values({
          merchantId: member.merchantId,
          phoneFingerprint: this.#marks.of(phone),
          removedAt,
        })
        .onConflictDoUpdate({
          target: [customerRemovals.merchantId, customerRemovals.phoneFingerprint],
          set: { removedAt },
        });
      await elevated(tx, () =>
        writeAudit(tx, meta, {
          actor: null,
          member,
          merchantId: member.merchantId,
          action: "customer.removed",
          entity: { id: member.merchantId, label: maskPhone(phone) },
        }),
      );
    });
  }
}
