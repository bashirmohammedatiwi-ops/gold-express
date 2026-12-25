/** إضافة الشحنة وتعديل بياناتها */
import {
  maskPhone,
  type Shipment,
  type shipmentCreateBody,
  shipmentNumber,
  type shipmentUpdateBody,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, merchants, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { changes } from "../../lib/audit.ts";
import { newToken } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { inBranches } from "../../lib/scope.ts";
import { priceShipment } from "../prices/pricing.ts";
import { claimRequest, completeRequest } from "./requests.ts";
import { lockShipment, recordEvent, type ShipmentPatch } from "./shipment-row.ts";
import { editable, performanceOf, viewShipment } from "./shipment-view.ts";

const ADDRESS_FIELDS = [
  "governorate",
  "areaId",
  "address",
  "recipientName",
  "recipientPhone",
  "recipientPhone2",
];

const UNPRICED: ShipmentPatch = {
  areaId: null,
  destinationBranchId: null,
  fee: null,
  destinationShare: null,
};

/** الخط الزمني يراه كل الفروع، فلا يظهر فيه قياس الأداء ولا أرقام الهاتف كاملة */
function hideInternal(values: Record<string, unknown>): Record<string, unknown> {
  const shown = Object.entries(values)
    .filter(([key]) => key !== "destinationShare")
    .map(([key, value]) => [
      key,
      key.startsWith("recipientPhone") && typeof value === "string" ? maskPhone(value) : value,
    ]);
  return Object.fromEntries(shown);
}

export class ShipmentWriter {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;
  readonly #webOrigin: string;

  constructor(db: Db, events: Pick<Events, "shipment">, webOrigin: string) {
    this.#db = db;
    this.#events = events;
    this.#webOrigin = webOrigin;
  }

  quote(actor: Actor, merchantId: number, areaId: number) {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await this.#merchant(tx, actor, merchantId);
      const priced = await this.#price(tx, merchant, areaId, null, new Date());
      return { fee: priced.fee, performance: performanceOf(actor, priced) };
    });
  }

  create(actor: Actor, input: z.output<typeof shipmentCreateBody>): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const { requestId, ...fields } = input;
      const existing = await claimRequest(tx, actor, requestId);
      if (existing) return viewShipment(tx, actor, existing, this.#webOrigin);

      const merchant = await this.#merchant(tx, actor, fields.merchantId);
      const createdAt = new Date();
      const placed =
        fields.areaId === null
          ? {}
          : await this.#price(tx, merchant, fields.areaId, fields.governorate, createdAt);
      const sequence = await tx.execute<{ n: string }>(
        sql`select nextval('shipment_number_seq') as n`,
      );
      const row = onlyRow(
        await tx
          .insert(shipments)
          .values({
            ...fields,
            ...placed,
            number: shipmentNumber(Number(onlyRow(sequence.rows).n)),
            trackingToken: newToken().slice(0, 24),
            merchantName: merchant.name,
            originBranchId: merchant.branchId,
            currentBranchId: merchant.branchId,
            createdAt,
            statusChangedAt: createdAt,
          })
          .returning(),
      );
      await recordEvent(tx, row, {
        at: createdAt,
        type: "create",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.originBranchId,
      });
      await this.#events.shipment(tx, {
        type: "create",
        at: createdAt,
        actor,
        before: null,
        after: row,
      });
      await completeRequest(tx, requestId, row.id);
      return viewShipment(tx, actor, row.number, this.#webOrigin);
    });
  }

  update(actor: Actor, number: string, input: z.output<typeof shipmentUpdateBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      const mode = editable(actor, row);
      const allowed = mode === "all" || Object.keys(input).every((k) => ADDRESS_FIELDS.includes(k));
      if (mode === "none" || !allowed) {
        throw new AppError(
          409,
          "not_editable",
          "لا يمكن تعديل هذه البيانات في حالة الشحنة الحالية",
        );
      }
      const patch: ShipmentPatch = { ...input };
      const areaId = input.areaId === undefined ? row.areaId : input.areaId;
      const governorate = input.governorate ?? row.governorate;
      if (areaId === null) {
        if (mode !== "all" && row.areaId !== null) throw invalidField("areaId", "اختر المنطقة");
        Object.assign(patch, UNPRICED);
      } else if (areaId !== row.areaId || governorate !== row.governorate) {
        const merchant = await this.#merchant(tx, null, row.merchantId, row);
        // بسعر يوم الإنشاء، فلا يمس سعر جديد شحنة قديمة
        Object.assign(patch, await this.#price(tx, merchant, areaId, governorate, row.createdAt));
      }
      const diff = changes(row, patch);
      if (!diff) return viewShipment(tx, actor, number, this.#webOrigin);
      const after = onlyRow(
        await tx.update(shipments).set(patch).where(eq(shipments.id, row.id)).returning(),
      );
      const at = new Date();
      await recordEvent(tx, after, {
        at,
        type: "edit",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.currentBranchId,
        details: { before: hideInternal(diff.before), after: hideInternal(diff.after) },
      });
      await this.#events.shipment(tx, { type: "edit", at, actor, before: row, after });
      return viewShipment(tx, actor, number, this.#webOrigin);
    });
  }

  /** null للمنفذ يعني شحنة موجودة، فقد يكون التاجر لفرع لا يراه المنفذ */
  async #merchant(
    tx: Tx,
    actor: Actor | null,
    id: number,
    existing?: { merchantName: string; originBranchId: number },
  ) {
    const [row] = await tx
      .select()
      .from(merchants)
      .where(and(eq(merchants.id, id), actor ? inBranches(actor, merchants.branchId) : undefined));
    if (row) {
      if (!existing && !row.isActive) throw invalidField("merchantId", "التاجر متوقف");
      return existing ? { ...row, branchId: existing.originBranchId } : row;
    }
    if (!existing) throw invalidField("merchantId", "التاجر غير موجود");
    throw new AppError(
      403,
      "origin_only",
      "تغيير المنطقة يغير الأجرة، ويقدر عليه فرع المصدر أو الإدارة العامة",
    );
  }

  async #price(
    tx: Tx,
    merchant: { id: number; priceListId: number | null; branchId: number },
    areaId: number,
    governorate: string | null,
    at: Date,
  ) {
    const [area] = await tx.select().from(areas).where(eq(areas.id, areaId));
    if (!area?.isActive) throw invalidField("areaId", "المنطقة غير موجودة");
    if (governorate !== null && area.governorate !== governorate) {
      throw invalidField("areaId", "المنطقة ليست من هذه المحافظة");
    }
    const priced = await priceShipment(tx, {
      merchantId: merchant.id,
      priceListId: merchant.priceListId,
      originBranchId: merchant.branchId,
      area,
      at,
    });
    return { ...priced, areaId, destinationBranchId: area.branchId };
  }
}
