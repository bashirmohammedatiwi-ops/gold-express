/** إنشاء التاجر لشحناته، وتعديلها وإلغاؤها قبل أن نستلمها. بعدها كل تغيير طلب يؤكده من بيده الشحنة */
import type {
  OwnShipment,
  ownQuoteBody,
  ownShipmentBody,
  ownShipmentEditBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Events, ShipmentHappening } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { insertShipment, placeOf, senderOf } from "../shipments/new-shipment.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import {
  forTimeline,
  recordEvent,
  SHIPMENT_LOCK,
  type ShipmentPatch,
  type ShipmentRow,
} from "../shipments/shipment-row.ts";
import { viewOwnShipment } from "./own-shipment-view.ts";

export class OwnShipmentsWriter {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;

  constructor(db: Db, events: Pick<Events, "shipment">) {
    this.#db = db;
    this.#events = events;
  }

  quote(member: Member, { storeId, areaId }: z.output<typeof ownQuoteBody>) {
    return this.#db.asMember(member, async (tx) => {
      const sender = await this.#sender(tx, member, storeId);
      const { fee } = await inOwnWords(placeOf(tx, sender, areaId, null, new Date()));
      return { fee };
    });
  }

  create(
    member: Member,
    shipment: z.output<typeof ownShipmentBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    return this.#db.asMember(member, (tx) => this.createIn(tx, member, shipment, meta));
  }

  async createIn(
    tx: Tx,
    member: Member,
    { requestId, ...fields }: z.output<typeof ownShipmentBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    const existing = await claimRequest(
      tx,
      { memberId: member.id },
      { id: requestId, operation: "create" },
    );
    if (existing) return viewOwnShipment(tx, member, existing);
    const sender = await this.#sender(tx, member, fields.storeId);
    const row = await inOwnWords(
      insertShipment(tx, sender, fields, {
        memberId: member.id,
        actorName: member.fullName,
        branchId: null,
      }),
    );
    await this.#tell(tx, { type: "create", at: row.createdAt, before: null, after: row });
    await completeRequest(tx, requestId, row.id);
    await log(tx, meta, member, "own_shipment.created", row);
    return viewOwnShipment(tx, member, row.number);
  }

  edit(
    member: Member,
    number: string,
    fields: z.output<typeof ownShipmentEditBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    return this.#db.asMember(member, async (tx) => {
      const row = await lockNew(tx, member, number);
      const isMoved = fields.areaId !== row.areaId || fields.governorate !== row.governorate;
      const patch: ShipmentPatch = {
        ...fields,
        // بأسعار لحظة الإنشاء، فلا يمس سعر جديد شحنة قديمة
        ...(isMoved &&
          (await inOwnWords(placeOf(tx, row, fields.areaId, fields.governorate, row.createdAt)))),
      };
      const diff = changes(row, patch);
      if (!diff) return viewOwnShipment(tx, member, number);
      await this.#save(tx, member, row, patch, {
        type: "edit",
        details: forTimeline(diff),
      });
      await log(tx, meta, member, "own_shipment.edited", row);
      return viewOwnShipment(tx, member, number);
    });
  }

  cancel(member: Member, number: string, meta: RequestMeta): Promise<OwnShipment> {
    return this.#db.asMember(member, async (tx) => {
      const row = await lockNew(tx, member, number);
      const patch = { status: "cancelled", statusChangedAt: new Date() } as const;
      await this.#save(tx, member, row, patch, { type: "cancel", note: "ألغاها التاجر" });
      await log(tx, meta, member, "own_shipment.cancelled", row);
      return viewOwnShipment(tx, member, number);
    });
  }

  async #save(
    tx: Tx,
    member: Member,
    row: ShipmentRow,
    patch: ShipmentPatch,
    event: { type: "edit" | "cancel"; note?: string; details?: Record<string, unknown> },
  ): Promise<void> {
    const after = onlyRow(
      await tx.update(shipments).set(patch).where(eq(shipments.id, row.id)).returning(),
    );
    const at = new Date();
    await recordEvent(tx, after, {
      ...event,
      at,
      memberId: member.id,
      actorName: member.fullName,
      branchId: row.currentBranchId,
    });
    await this.#tell(tx, { type: event.type, at, note: event.note ?? null, before: row, after });
  }

  /** الأقسام التي تسمع تكتب في عملنا الداخلي، ولا يصل إليه التاجر */
  #tell(tx: Tx, happening: Omit<ShipmentHappening, "actor">): Promise<void> {
    return elevated(tx, () => this.#events.shipment(tx, { ...happening, actor: null }));
  }

  /** متجر من متاجره هو، ولو أرسل غيره */
  #sender(tx: Tx, member: Member, storeId: number | null) {
    if (storeId !== null && !member.allStores && !member.storeIds.includes(storeId)) {
      throw invalidField("storeId", "ليس من متاجرك");
    }
    const { merchantId } = member;
    return senderOf(tx, eq(merchants.id, merchantId), { merchantId, storeId });
  }
}

/** القاعدة لا تقفل للتاجر إلا ما لم نستلمه، فالغائب عن القفل إما ليس له وإما فات وقته */
async function lockNew(tx: Tx, member: Member, number: string): Promise<ShipmentRow> {
  const mine = and(eq(shipments.number, number), shipmentsOfMember(member));
  const [row] = await tx.select().from(shipments).where(mine).for(SHIPMENT_LOCK);
  if (row?.status === "new") return row;
  if ((await tx.$count(shipments, mine)) === 0) throw notFound("الشحنة");
  throw new AppError(
    409,
    "already_picked_up",
    "تحركت هذه الشحنة، فتغييرها الآن طلب يؤكده من بيده الشحنة",
  );
}

/** صفحة الأسعار عندنا لا عنده */
async function inOwnWords<T>(pricing: Promise<T>): Promise<T> {
  try {
    return await pricing;
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "no_price") throw error;
    throw new AppError(409, "no_price", "لا نوصل إلى هذه المنطقة بعد. تواصل معنا", {
      areaId: "لا نوصل إليها بعد",
    });
  }
}

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "own_shipment.created" | "own_shipment.edited" | "own_shipment.cancelled",
  { number, recipientName }: ShipmentRow,
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: number, label: recipientName ?? number },
  });
