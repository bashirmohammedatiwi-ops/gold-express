/** إضافة الشحنة وتعديل بياناتها */
import {
  maskPhone,
  type quoteBody,
  type Shipment,
  type shipmentCreateBody,
  shipmentNumber,
  type shipmentUpdateBody,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, branches, merchants, shipments, stores } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { changes } from "../../lib/audit.ts";
import { newToken } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { branchesInScope, merchantsInScope } from "../../lib/scope.ts";
import { priceShipment } from "../prices/pricing.ts";
import { operatorOf } from "./operator.ts";
import { claimRequest, completeRequest } from "./requests.ts";
import { lockShipment, recordEvent, type ShipmentPatch, type ShipmentRow } from "./shipment-row.ts";
import { editable, pricingOf, viewShipment } from "./shipment-view.ts";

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
  feeSource: null,
  agreementId: null,
  destinationShare: null,
};

/** الخط الزمني يراه كل الفروع، فلا يظهر فيه ما يخص الأسعار ولا أرقام الهاتف كاملة */
const INTERNAL_FIELDS = ["destinationShare", "feeSource", "agreementId"];
function hideInternal(values: Record<string, unknown>): Record<string, unknown> {
  const shown = Object.entries(values)
    .filter(([key]) => !INTERNAL_FIELDS.includes(key))
    .map(([key, value]) => [
      key,
      key.startsWith("recipientPhone") && typeof value === "string" ? maskPhone(value) : value,
    ]);
  return Object.fromEntries(shown);
}

/** أجرة الشحنة بعد تصحيح منطقتها. تحديد المنطقة أول مرة ليس تصحيحاً، فلا أجرة قبله */
function feeAfterMove(
  { fee: first }: ShipmentRow,
  fee: number,
  codAmount: number,
  change: z.output<typeof shipmentUpdateBody>["areaChange"],
): number {
  if (first === null) return fee;
  if (!change) throw invalidField("areaChange", "اكتب سبب تغيير المنطقة");
  const charged = change.ourMistake ? Math.min(first, fee) : fee;
  if (charged > first && charged > codAmount && !change.merchantAgreed) {
    throw invalidField(
      "areaChange",
      "الأجرة الجديدة أكبر من مبلغ الشحنة. يلزم أن يوافق التاجر أولاً",
    );
  }
  return charged;
}

const movesTo = (row: ShipmentRow, to: ShipmentPatch): boolean =>
  (["governorate", "areaId", "address"] as const).some(
    (key) => to[key] !== undefined && to[key] !== row[key],
  );

interface Sender {
  merchantId: number;
  merchantName: string;
  storeId: number | null;
  storeName: string | null;
  /** قائمة أسعاره لحظة الإنشاء */
  priceListId: number | null;
  originBranchId: number;
}

export class ShipmentWriter {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;

  constructor(db: Db, events: Pick<Events, "shipment">) {
    this.#db = db;
    this.#events = events;
  }

  quote(actor: Actor, { merchantId, storeId, areaId }: z.output<typeof quoteBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const sender = await this.#sender(tx, actor, merchantId, storeId);
      const priced = await this.#price(tx, sender, areaId, null, new Date());
      return { fee: priced.fee, pricing: pricingOf(actor, priced) };
    });
  }

  create(actor: Actor, input: z.output<typeof shipmentCreateBody>): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const { requestId, ...fields } = input;
      const existing = await claimRequest(tx, actor, { id: requestId, operation: "create" });
      if (existing) return viewShipment(tx, actor, existing);

      const sender = await this.#sender(tx, actor, fields.merchantId, fields.storeId);
      const createdAt = new Date();
      const placed =
        fields.areaId === null
          ? {}
          : await this.#price(tx, sender, fields.areaId, fields.governorate, createdAt);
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
            ...sender,
            currentBranchId: sender.originBranchId,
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
      return viewShipment(tx, actor, row.number);
    });
  }

  update(actor: Actor, number: string, input: z.output<typeof shipmentUpdateBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      const mode = editable(await operatorOf(tx, actor), row);
      const { areaChange, ...fields } = input;
      const allowed =
        mode === "all" || Object.keys(fields).every((k) => ADDRESS_FIELDS.includes(k));
      if (mode === "none" || !allowed) {
        throw new AppError(
          409,
          "not_editable",
          "لا يمكن تعديل هذه البيانات في حالة الشحنة الحالية",
        );
      }
      const patch: ShipmentPatch = { ...fields };
      if (movesTo(row, fields)) patch.addressFailedAt = null;
      const areaId = input.areaId === undefined ? row.areaId : input.areaId;
      const governorate = input.governorate ?? row.governorate;
      if (areaId === null) {
        if (mode !== "all" && row.areaId !== null) throw invalidField("areaId", "اختر المنطقة");
        Object.assign(patch, UNPRICED);
      } else if (areaId !== row.areaId || governorate !== row.governorate) {
        const [origin] = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.id, row.originBranchId), branchesInScope(actor)));
        if (!origin) {
          throw new AppError(
            403,
            "origin_only",
            "تغيير المنطقة يغير الأجرة، ويقدر عليه فرع المصدر أو الإدارة العامة",
          );
        }
        // بأسعار لحظة الإنشاء، فلا يمس سعر جديد شحنة قديمة
        const priced = await this.#price(tx, row, areaId, governorate, row.createdAt);
        const fee = feeAfterMove(row, priced.fee, input.codAmount ?? row.codAmount, areaChange);
        Object.assign(patch, priced, { fee });
      }
      const diff = changes(row, patch);
      if (!diff) return viewShipment(tx, actor, number);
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
        note: areaChange?.reason,
        details: { before: hideInternal(diff.before), after: hideInternal(diff.after) },
      });
      await this.#events.shipment(tx, { type: "edit", at, actor, before: row, after });
      return viewShipment(tx, actor, number);
    });
  }

  /** من أين تخرج الشحنة: التاجر ومتجره وفرع المصدر */
  async #sender(tx: Tx, actor: Actor, merchantId: number, storeId: number | null): Promise<Sender> {
    const [merchant] = await tx
      .select()
      .from(merchants)
      .where(and(eq(merchants.id, merchantId), merchantsInScope(actor)));
    if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
    if (!merchant.isActive) throw invalidField("merchantId", "التاجر متوقف");
    const sender = {
      merchantId,
      merchantName: merchant.name,
      priceListId: merchant.priceListId,
    };
    const active = await tx
      .select()
      .from(stores)
      .where(and(eq(stores.merchantId, merchantId), stores.isActive));
    if (storeId === null) {
      if (active.length > 0) throw invalidField("storeId", "اختر المتجر");
      return { ...sender, storeId, storeName: null, originBranchId: merchant.branchId };
    }
    const store = active.find((s) => s.id === storeId);
    if (!store) throw invalidField("storeId", "المتجر غير موجود أو متوقف");
    return { ...sender, storeId, storeName: store.name, originBranchId: store.branchId };
  }

  async #price(
    tx: Tx,
    sender: Omit<Sender, "merchantName" | "storeName">,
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
      merchantId: sender.merchantId,
      storeId: sender.storeId,
      priceListId: sender.priceListId,
      originBranchId: sender.originBranchId,
      area,
      at,
    });
    return { ...priced, areaId, destinationBranchId: area.branchId };
  }
}
