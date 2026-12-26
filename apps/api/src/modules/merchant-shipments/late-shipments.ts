/**
 * شحنة كتبها موظف بلا إنترنت، ثم خرج من عمله قبل أن تصل: لا تُنشأ وحدها، وينتظر فيها صاحب
 * الحساب. جلسته انتهت، فيُعرف من هاتفه المسجل
 */
import {
  type LateShipment,
  type lateShipmentBody,
  memberCan,
  type OwnShipment,
} from "@dahab/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import {
  areas,
  lateShipments,
  merchantDevices,
  merchantMembers,
  processedRequests,
  stores,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { sha256 } from "../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { countRequest } from "../auth/request-rate.ts";
import { loadMember } from "../merchant-team/places.ts";
import type { OwnShipmentsWriter } from "./own-shipments.writer.ts";

/** من موظف واحد. أكثر منها ليس عمل يوم انقطع فيه الإنترنت */
const MOST_WAITING = 200;

export class LateShipments {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;

  constructor(db: Db, writer: OwnShipmentsWriter) {
    this.#db = db;
    this.#writer = writer;
  }

  /** الهاتف يمسح نسخته بعد جوابنا، فتُحفظ في معاملة وحدها لا تتبع عدّاد الطلبات السريع */
  async receive(
    device: string | undefined,
    { memberId, writtenAt, shipment }: z.output<typeof lateShipmentBody>,
    meta: RequestMeta,
  ): Promise<void> {
    const { merchantId, fullName } = await this.#db.asSystem((tx) =>
      writerOn(tx, device, memberId),
    );
    await this.#db.asSystem(async (tx) => {
      const { requestId, ...fields } = shipment;
      // وصلت وهو يعمل، ولم يصله الجواب
      const isCreated = await tx.$count(processedRequests, eq(processedRequests.id, requestId));
      if (isCreated > 0) return;
      await assertPlace(tx, merchantId, fields);
      const waiting = and(eq(lateShipments.memberId, memberId), isNull(lateShipments.decision));
      if ((await tx.$count(lateShipments, waiting)) >= MOST_WAITING) {
        throw new AppError(409, "late_full", "عند صاحب الحساب شحنات كثيرة تنتظره. اتصل به");
      }
      const added = await tx
        .insert(lateShipments)
        .values({ requestId, merchantId, memberId, fields, writtenAt: new Date(writtenAt) })
        .onConflictDoNothing()
        .returning({ id: lateShipments.id });
      if (added.length === 0) return;
      await writeAudit(tx, meta, {
        ...{ actor: null, member: { id: memberId, fullName }, merchantId },
        action: "own_shipment.late",
        entity: { id: requestId, label: fields.recipientName },
      });
    });
  }

  list(owner: Member): Promise<LateShipment[]> {
    return this.#db.asMember(owner, async (tx) => {
      const rows = await tx
        .select({
          late: lateShipments,
          memberName: merchantMembers.fullName,
          storeName: stores.name,
          areaName: areas.name,
        })
        .from(lateShipments)
        .innerJoin(merchantMembers, eq(merchantMembers.id, lateShipments.memberId))
        .leftJoin(stores, sql`${stores.id} = (${lateShipments.fields} ->> 'storeId')::int`)
        .innerJoin(areas, sql`${areas.id} = (${lateShipments.fields} ->> 'areaId')::int`)
        .where(and(eq(lateShipments.merchantId, owner.merchantId), isNull(lateShipments.decision)))
        .orderBy(asc(lateShipments.writtenAt), asc(lateShipments.id))
        .limit(MOST_WAITING);
      return rows.flatMap(({ late: { id, fields, writtenAt }, ...names }) => {
        if (!fields) return [];
        const { recipientName, recipientPhone, governorate, address, codAmount, pieces } = fields;
        return {
          ...{ id, ...names, writtenAt: writtenAt.toISOString() },
          ...{ recipientName, recipientPhone, governorate, address, codAmount, pieces },
        };
      });
    });
  }

  /** تُنشأ باسم صاحب الحساب كما كُتبت، وبسعر اليوم */
  create(owner: Member, id: number, meta: RequestMeta): Promise<OwnShipment> {
    return this.#db.asMember(owner, async (tx) => {
      const { requestId, fields, about } = await decide(tx, owner, id, "created");
      const made = await this.#writer.createIn(tx, owner, { requestId, ...fields }, meta);
      await writeAudit(tx, meta, { ...about, action: "own_shipment.late_created" });
      return made;
    });
  }

  delete(owner: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(owner, async (tx) => {
      const { about } = await decide(tx, owner, id, "deleted");
      await writeAudit(tx, meta, { ...about, action: "own_shipment.late_deleted" });
    });
  }
}

/** من كتبها على هذا الهاتف، بعد أن خرج من عمله أو سُحب منه إدخال الشحنات */
async function writerOn(tx: Tx, device: string | undefined, memberId: number) {
  const [writer] = await tx
    .select({
      personId: merchantDevices.personId,
      merchantId: merchantMembers.merchantId,
      fullName: merchantMembers.fullName,
    })
    .from(merchantDevices)
    .innerJoin(merchantMembers, eq(merchantMembers.personId, merchantDevices.personId))
    .where(
      and(eq(merchantDevices.tokenHash, sha256(device ?? "")), eq(merchantMembers.id, memberId)),
    );
  if (!writer) throw notFound("مكان عملك");
  await countRequest(tx, writer.personId);
  const now = await loadMember(tx, memberId);
  if (now && memberCan(now, "shipments.create")) {
    throw new AppError(409, "still_working", "ادخل من جديد لتُرسل ما كتبته");
  }
  return writer;
}

async function assertPlace(
  tx: Tx,
  merchantId: number,
  { storeId, areaId }: { storeId: number | null; areaId: number },
): Promise<void> {
  if ((await tx.$count(areas, eq(areas.id, areaId))) === 0) {
    throw invalidField("areaId", "اختر المنطقة من القائمة");
  }
  if (storeId === null) return;
  const his = and(eq(stores.id, storeId), eq(stores.merchantId, merchantId));
  if ((await tx.$count(stores, his)) === 0) throw invalidField("storeId", "ليس من متاجرك");
}

async function decide(tx: Tx, owner: Member, id: number, decision: "created" | "deleted") {
  const [row] = await tx
    .select({ late: lateShipments, writtenBy: merchantMembers.fullName })
    .from(lateShipments)
    .innerJoin(merchantMembers, eq(merchantMembers.id, lateShipments.memberId))
    .where(and(eq(lateShipments.id, id), eq(lateShipments.merchantId, owner.merchantId)))
    .for("update", { of: lateShipments });
  const fields = row?.late.fields;
  // القاعدة لا تقفل ما قرر فيه من هاتفه الثاني
  if (!row || !fields) throw new AppError(409, "already_decided", "قررت فيها من قبل");
  const { requestId } = row.late;
  await tx
    .update(lateShipments)
    .set({ decision, decidedAt: new Date(), fields: null })
    .where(eq(lateShipments.id, id));
  const about = {
    ...{ actor: null, member: owner, merchantId: owner.merchantId, branchId: owner.branchId },
    entity: { id: requestId, label: fields.recipientName },
    after: { writtenBy: row.writtenBy },
  };
  return { requestId, fields, about };
}
