/** إضافة الشحنة وتعديل بياناتها */
import type {
  addParcelBody,
  quoteBody,
  Shipment,
  shipmentCreateBody,
  shipmentUpdateBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches, photos, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { branchesInScope, merchantsInScope, shipmentsInScope } from "../../lib/scope.ts";
import { growOrder, sameCustomer } from "./add-parcel.ts";
import { linkGoodsPhotos } from "./goods-photos.ts";
import { assertGoods, goodsAskedAt } from "./goods-rule.ts";
import { keepNote } from "./internal-note.ts";
import {
  assertExpectedOrigin,
  type Creator,
  insertShipment,
  type NewFields,
  placeOf,
  type Sender,
  senderOf,
} from "./new-shipment.ts";
import { operatorOf } from "./operator.ts";
import { insertParcels, type OrderPlace, pricedInOrder, waitForOrder } from "./order-parcels.ts";
import { claimRequest, completeRequest } from "./requests.ts";
import {
  forTimeline,
  lockShipment,
  recordEvent,
  type ShipmentPatch,
  type ShipmentRow,
  shipmentSeen,
} from "./shipment-row.ts";
import { editable, pricingOf, viewShipment } from "./shipment-view.ts";

const ADDRESS_FIELDS = [
  "governorate",
  "areaId",
  "address",
  "recipientName",
  "recipientPhone",
  "recipientPhone2",
];

/** بلا منطقة لا أجرة، ولا فرع توصيل */
export const UNPRICED: ShipmentPatch = {
  areaId: null,
  destinationBranchId: null,
  fee: null,
  feeSource: null,
  agreementId: null,
  destinationShare: null,
};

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

async function isInScope(tx: Tx, actor: Actor, branchId: number): Promise<boolean> {
  return (await tx.$count(branches, and(eq(branches.id, branchId), branchesInScope(actor)))) > 0;
}

export class ShipmentWriter {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;

  constructor(db: Db, events: Pick<Events, "shipment">) {
    this.#db = db;
    this.#events = events;
  }

  /** من يضيف شحنة يعمل في الفرع الذي تخرج منه. وللتاجر متجر في فرع آخر يراه ولا يضيف له */
  async #sender(tx: Tx, actor: Actor, of: Pick<Sender, "merchantId" | "storeId">) {
    const sender = await senderOf(tx, merchantsInScope(actor), of);
    if (await isInScope(tx, actor, sender.originBranchId)) return sender;
    throw invalidField(
      sender.storeId === null ? "merchantId" : "storeId",
      "شحناته تخرج من فرع آخر، ويضيفها ذلك الفرع أو الإدارة العامة",
    );
  }

  asked(actor: Actor, of: Pick<Sender, "merchantId" | "storeId">) {
    return this.#db.asActor(actor, async (tx) =>
      goodsAskedAt(tx, (await this.#sender(tx, actor, of)).originBranchId),
    );
  }

  quote(actor: Actor, { merchantId, storeId, areaId }: z.output<typeof quoteBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const sender = await this.#sender(tx, actor, { merchantId, storeId });
      const priced = await placeOf(tx, sender, areaId, null, new Date());
      return { fee: priced.fee, pricing: pricingOf(actor, priced) };
    });
  }

  create(actor: Actor, input: z.output<typeof shipmentCreateBody>): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) =>
      viewShipment(tx, actor, (await this.createIn(tx, actor, input)).number),
    );
  }

  /** داخل معاملة من يكمل بعدها عملاً آخر. طلب أُعيد إرساله ليس جديداً، وما بعده حدث معه */
  async createIn(
    tx: Tx,
    actor: Actor,
    input: z.output<typeof shipmentCreateBody>,
    expectedOriginBranchId?: number,
  ): Promise<{ number: string; isNew: boolean }> {
    const { requestId, photoIds, internalNote, moreParcels, ...fields } = input;
    const claim = { id: requestId, operation: "create" as const };
    const existing = await claimRequest(tx, { actorId: actor.id }, claim);
    if (existing) return { number: existing, isNew: false };
    const [row] = await insertParcels(fields, moreParcels, (parcel, order) =>
      this.insertIn(tx, actor, parcel, { photoIds, order, expectedOriginBranchId }),
    );
    if (!row) throw new Error("an order has no parcels");
    await linkGoodsPhotos(tx, row, photoIds, eq(photos.userId, actor.id));
    if (internalNote !== null) await keepNote(tx, actor, row.id, internalNote);
    await completeRequest(tx, requestId, row.id);
    return { number: row.number, isNew: true };
  }

  /** طرد يزيد على شحنة محفوظة ما زالت عند التاجر */
  addParcel(
    actor: Actor,
    number: string,
    { requestId, photoIds, ...parcel }: z.output<typeof addParcelBody>,
    meta: RequestMeta,
  ): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const claim = { id: requestId, operation: "create" as const };
      const existing = await claimRequest(tx, { actorId: actor.id }, claim);
      if (existing) return viewShipment(tx, actor, existing);
      const base = await shipmentSeen(tx, shipmentsInScope(actor), number);
      const row = await growOrder(tx, base, { actor }, (now, order) =>
        this.insertIn(
          tx,
          actor,
          { ...sameCustomer(now), ...parcel, merchantId: now.merchantId, storeId: now.storeId },
          { photoIds, order, expectedOriginBranchId: now.originBranchId },
        ),
      );
      await linkGoodsPhotos(tx, row, photoIds, eq(photos.userId, actor.id));
      await writeAudit(tx, meta, {
        ...{ actor, action: "shipment.parcel_added", entity: { id: number, label: number } },
        branchId: actor.branchId ?? row.originBranchId,
        after: { addedParcel: row.number, parcelCount: row.parcelCount },
      });
      await completeRequest(tx, requestId, row.id);
      return viewShipment(tx, actor, row.number);
    });
  }

  /** شحنة واحدة في معاملة من يطلبها: من شاشتها، أو سطراً من ملف */
  async insertIn(
    tx: Tx,
    actor: Actor,
    { merchantId, storeId, ...fields }: NewFields & Pick<Sender, "merchantId" | "storeId">,
    /** لسطر الملف مصدره، ولا صورة معه */
    {
      photoIds,
      source,
      expectedOriginBranchId,
      order,
    }: {
      photoIds?: readonly number[];
      source?: Creator["source"];
      expectedOriginBranchId?: number | undefined;
      order?: OrderPlace | undefined;
    },
  ): Promise<ShipmentRow> {
    const sender = await this.#sender(tx, actor, { merchantId, storeId });
    // بعد حسم إعادة الطلب وفحص النطاق، وعلى المنشأ نفسه الذي يدخل في تسعير كل طرد وحفظه.
    assertExpectedOrigin(sender, expectedOriginBranchId);
    await assertGoods(tx, sender.originBranchId, fields, photoIds);
    const by = { actorId: actor.id, actorName: actor.fullName, branchId: actor.branchId };
    const row = await insertShipment(
      tx,
      sender,
      fields,
      { ...by, ...(source && { source }) },
      order,
    );
    await this.#events.shipment(tx, {
      type: "create",
      at: row.createdAt,
      actor,
      before: null,
      after: row,
    });
    return row;
  }

  update(
    actor: Actor,
    number: string,
    input: z.output<typeof shipmentUpdateBody>,
    meta: RequestMeta,
  ) {
    return this.#db.asActor(actor, async (tx) => {
      await waitForOrder(tx, number);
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
        if (!(await isInScope(tx, actor, row.originBranchId))) {
          throw new AppError(
            403,
            "origin_only",
            "تغيير المنطقة يغير الأجرة، ويقدر عليه فرع المصدر أو الإدارة العامة",
          );
        }
        // بأسعار لحظة الإنشاء، فلا يمس سعر جديد شحنة قديمة
        const own = await placeOf(tx, row, areaId, governorate, row.createdAt);
        const priced = await pricedInOrder(tx, row, own);
        const fee = feeAfterMove(row, priced.fee, input.codAmount ?? row.codAmount, areaChange);
        Object.assign(patch, priced, { fee });
      }
      const diff = changes(row, patch);
      if (!diff) return viewShipment(tx, actor, number);
      const after = onlyRow(
        await tx.update(shipments).set(patch).where(eq(shipments.id, row.id)).returning(),
      );
      const at = new Date();
      const details = forTimeline(diff);
      const branchId = actor.branchId ?? row.currentBranchId;
      await recordEvent(tx, after, {
        ...{ at, type: "edit", branchId, details, note: areaChange?.reason },
        ...{ actorId: actor.id, actorName: actor.fullName },
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "shipment.edited", entity: { id: number, label: number } },
        ...{ branchId: branchId ?? row.originBranchId, ...details },
      });
      await this.#events.shipment(tx, { type: "edit", at, actor, before: row, after });
      return viewShipment(tx, actor, number);
    });
  }
}
