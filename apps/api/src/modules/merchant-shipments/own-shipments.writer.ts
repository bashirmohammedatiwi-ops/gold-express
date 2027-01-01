/** إنشاء التاجر لشحناته، وتعديلها وإلغاؤها قبل أن نستلمها. بعدها كل تغيير طلب يؤكده من بيده الشحنة */
import type {
  Governorate,
  OwnShipment,
  ownParcelBody,
  ownQuoteBody,
  ownShipmentBody,
  ownShipmentEditBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, photos, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Events, ShipmentHappening } from "../../lib/events.ts";
import { type Member, worksIn } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { requireSalesChannel } from "../merchant-presets/merchant-presets.service.ts";
import { pickGoods, putGoods } from "../merchant-shop/shipment-goods.ts";
import { growOrder, sameCustomer } from "../shipments/add-parcel.ts";
import { linkGoodsPhotos } from "../shipments/goods-photos.ts";
import { assertGoods, goodsAskedAt } from "../shipments/goods-rule.ts";
import {
  assertExpectedOrigin,
  type Creator,
  insertShipment,
  type NewFields,
  placeOf,
  senderOf,
} from "../shipments/new-shipment.ts";
import {
  feeBearerOf,
  insertParcels,
  leaveOrderFee,
  type OrderPlace,
  pricedInOrder,
  waitForOrder,
} from "../shipments/order-parcels.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import {
  forTimeline,
  recordEvent,
  SHIPMENT_LOCK,
  type ShipmentPatch,
  type ShipmentRow,
  shipmentSeen,
} from "../shipments/shipment-row.ts";
import { UNPRICED } from "../shipments/shipment-writer.service.ts";
import { checkLabel } from "./blank-labels.ts";
import { viewOwnShipment } from "./own-shipment-view.ts";

export class OwnShipmentsWriter {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;
  readonly #trackingBase: string;

  constructor(db: Db, events: Pick<Events, "shipment">, trackingBase: string) {
    this.#db = db;
    this.#events = events;
    this.#trackingBase = trackingBase;
  }

  quote(member: Member, place: z.output<typeof ownQuoteBody>) {
    return this.#db.asMember(member, (tx) => this.quoteIn(tx, member, place));
  }

  async quoteIn(tx: Tx, member: Member, { storeId, areaId }: z.output<typeof ownQuoteBody>) {
    const sender = await this.#sender(tx, member, storeId);
    const { fee } = await inOwnWords(placeOf(tx, sender, areaId, null, new Date()));
    return { fee };
  }

  create(
    member: Member,
    shipment: z.output<typeof ownShipmentBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    return this.#db.asMember(member, (tx) => this.createIn(tx, member, shipment, meta));
  }

  asked(member: Member, storeId: number | null) {
    return this.#db.asMember(member, async (tx) =>
      goodsAskedAt(tx, (await this.#sender(tx, member, storeId)).originBranchId),
    );
  }

  async createIn(
    tx: Tx,
    member: Member,
    // شحنة كُتبت بلا إنترنت قبل هذا القسم محفوظة عندنا بلا goods
    {
      requestId,
      photoIds,
      goods = [],
      channelId,
      moreParcels = [],
      ...fields
    }: z.output<typeof ownShipmentBody>,
    meta: RequestMeta,
    labelNumber?: string,
  ): Promise<OwnShipment> {
    const existing = await claimRequest(
      tx,
      { memberId: member.id },
      { id: requestId, operation: "create", ...(labelNumber && { number: labelNumber }) },
    );
    if (existing) return viewOwnShipment(tx, member, existing, this.#trackingBase);
    if (labelNumber) {
      if (moreParcels.length) throw invalidField("moreParcels", "يحتاج كل طرد إلى ملصق مستقل");
      await checkLabel(tx, member, fields.storeId, labelNumber, true);
    }
    const { lines, text } = await pickGoods(tx, member, goods);
    const channel =
      channelId == null ? null : await requireSalesChannel(tx, member, fields.storeId, channelId);
    const [row] = await insertParcels(
      {
        ...fields,
        channelId: channel?.id ?? null,
        channelName: channel?.name ?? null,
        description: text || fields.description,
      },
      moreParcels,
      (parcel, order) =>
        this.insertIn(tx, member, parcel, meta, { goods: { photoIds }, order, labelNumber }),
    );
    if (!row) throw new Error("an order has no parcels");
    await putGoods(tx, row, lines, "create");
    await linkGoodsPhotos(tx, row, photoIds ?? [], eq(photos.memberId, member.id));
    await completeRequest(tx, requestId, row.id);
    // لا يمر الطلب المعاد من هنا. نحافظ على القراءة الكاملة للطرود والملحقات.
    const plain = !moreParcels.length && !lines.length && !photoIds?.length;
    return viewOwnShipment(tx, member, row.number, this.#trackingBase, plain ? row.id : undefined);
  }

  /** طرد نسيه: يزيد على طلب ما زال عنده */
  addParcel(
    member: Member,
    number: string,
    { requestId, photoIds, ...parcel }: z.output<typeof ownParcelBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    return this.#db.asMember(member, async (tx) => {
      const claim = { id: requestId, operation: "create" as const };
      const existing = await claimRequest(tx, { memberId: member.id }, claim);
      if (existing) return viewOwnShipment(tx, member, existing, this.#trackingBase);
      const base = await shipmentSeen(tx, shipmentsOfMember(member), number);
      const row = await growOrder(tx, base, { member }, (now, order) =>
        this.insertIn(tx, member, { ...sameCustomer(now), ...parcel, storeId: now.storeId }, meta, {
          goods: { photoIds },
          order,
          expectedOriginBranchId: now.originBranchId,
        }),
      );
      await linkGoodsPhotos(tx, row, photoIds, eq(photos.memberId, member.id));
      const details = { after: { addedParcel: row.number, parcelCount: row.parcelCount } };
      await log(tx, meta, member, "own_shipment.parcel_added", base, details);
      await completeRequest(tx, requestId, row.id);
      return viewOwnShipment(tx, member, row.number, this.#trackingBase);
    });
  }

  async insertIn(
    tx: Tx,
    member: Member,
    { storeId, ...fields }: NewFields & { storeId: number | null },
    meta: RequestMeta,
    /**
     * goods يغيب لنظام التاجر: يعمل بلا إنسان يقرأ ما نطلبه، فلا يوقفه إعداد في فرعنا.
     * وsource لما لم يُكتب باليد في التطبيق
     */
    {
      source,
      expectedOriginBranchId,
      goods,
      order,
      labelNumber,
    }: {
      source?: Creator["source"];
      expectedOriginBranchId?: number;
      goods?: { photoIds: readonly number[] | undefined };
      order?: OrderPlace | undefined;
      labelNumber?: string | undefined;
    },
  ): Promise<ShipmentRow> {
    assertWorksIn(member, fields.governorate);
    const sender = await this.#sender(tx, member, storeId);
    assertExpectedOrigin(sender, expectedOriginBranchId);
    if (goods) await assertGoods(tx, sender.originBranchId, fields, goods.photoIds);
    const row = await inOwnWords(
      insertShipment(
        tx,
        sender,
        fields,
        { memberId: member.id, actorName: member.fullName, branchId: null, source },
        order,
        labelNumber,
      ),
    );
    await this.#tell(tx, { type: "create", at: row.createdAt, before: null, after: row });
    await log(tx, meta, member, "own_shipment.created", row);
    return row;
  }

  edit(
    member: Member,
    number: string,
    { goods, ...fields }: z.output<typeof ownShipmentEditBody>,
    meta: RequestMeta,
  ): Promise<OwnShipment> {
    return this.#db.asMember(member, async (tx) => {
      await this.editIn(
        tx,
        member,
        number,
        async (row) => {
          const { lines, text } = await pickGoods(tx, member, goods, row);
          const description = text || fields.description;
          // نسخة قديمة من التطبيق تعيد الوصف كما هو ولا تعرف البضاعة، فتبقى
          if (description !== row.description) await putGoods(tx, row, lines, "edit");
          return { ...fields, description };
        },
        meta,
      );
      return viewOwnShipment(tx, member, number, this.#trackingBase);
    });
  }

  /** fieldsFrom تقرأ الشحنة وهي مقفلة، لمن يرسل ما تغيّر وحده */
  async editIn(
    tx: Tx,
    member: Member,
    number: string,
    fieldsFrom: (row: ShipmentRow) => Partial<NewFields> | Promise<Partial<NewFields>>,
    meta: RequestMeta,
  ): Promise<void> {
    await waitForOrder(tx, number);
    const row = await lockNew(tx, member, number);
    const fields = await fieldsFrom(row);
    if (fields.governorate) assertWorksIn(member, fields.governorate);
    const bearer = isMoved(row, fields) ? await feeBearerOf(tx, row) : undefined;
    if (bearer?.status === "new") {
      // الأجرة على طرد آخر: يتغير مكان الطلب منه ويصل إلى هذا، ثم يبقى ما يخص هذا وحده
      const { areaId, areaText, governorate, address = row.address } = fields;
      const place = { areaId, areaText, governorate: governorate ?? row.governorate, address };
      await this.editIn(tx, member, bearer.number, () => place, meta);
      return this.editIn(tx, member, number, () => fields, meta);
    }
    const patch = { ...fields, ...(await pricedAgain(tx, row, fields)) };
    const diff = changes(row, patch);
    if (!diff) return;
    const details = forTimeline(diff);
    await this.#save(tx, member, row, patch, { type: "edit", details });
    await log(tx, meta, member, "own_shipment.edited", row, details);
  }

  cancel(member: Member, number: string, meta: RequestMeta): Promise<OwnShipment> {
    return this.#db.asMember(member, async (tx) => {
      await this.cancelIn(tx, member, number, meta);
      return viewOwnShipment(tx, member, number, this.#trackingBase);
    });
  }

  async cancelIn(tx: Tx, member: Member, number: string, meta: RequestMeta): Promise<void> {
    const at = new Date();
    const row = await leaveOrderFee(tx, await lockNew(tx, member, number), at);
    const patch = { status: "cancelled", statusChangedAt: at } as const;
    await this.#save(tx, member, row, patch, { type: "cancel", note: "ألغاها التاجر" });
    await log(tx, meta, member, "own_shipment.cancelled", row);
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

function assertWorksIn(member: Member, governorate: Governorate): void {
  if (worksIn(member, governorate)) return;
  throw invalidField("areaId", "طلبات هذه المحافظة يكتبها موظف آخر عندكم");
}

const isMoved = (
  row: ShipmentRow,
  { areaId = row.areaId, governorate = row.governorate }: Partial<NewFields>,
): boolean => areaId !== row.areaId || governorate !== row.governorate;

/** أجرتها في مكانها الجديد، بأسعار لحظة الإنشاء، فلا يمس سعر جديد شحنة قديمة */
async function pricedAgain(
  tx: Tx,
  row: ShipmentRow,
  fields: Partial<NewFields>,
): Promise<ShipmentPatch> {
  if (!isMoved(row, fields)) return {};
  const { areaId = row.areaId, governorate = row.governorate } = fields;
  if (areaId === null) return UNPRICED;
  const priced = await inOwnWords(placeOf(tx, row, areaId, governorate, row.createdAt));
  return pricedInOrder(tx, row, priced);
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
  action: `own_shipment.${"created" | "edited" | "parcel_added" | "cancelled"}`,
  { number, recipientName }: ShipmentRow,
  details: Pick<AuditEvent, "before" | "after"> = {},
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: number, label: recipientName ?? number },
    ...details,
  });
