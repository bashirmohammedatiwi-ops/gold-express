/** من يرفع الملف: موظف التاجر من تطبيقه، أو موظفنا عنه. بعدهما طريق الملف واحد */
import { and, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { branches, merchants, shipmentUploads, stores } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import type { AuditEvent } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { branchesInScope, inBranches, merchantsInScope } from "../../lib/scope.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import type { NewFields } from "../shipments/new-shipment.ts";
import type { ShipmentWriter } from "../shipments/shipment-writer.service.ts";

/** المتجر الذي تخرج منه شحناته، وفرعه */
export interface Outlet {
  storeId: number | null;
  branchId: number;
}
type UploadedShipmentFields = NewFields & { merchantId: number; storeId: number | null };

export interface Uploader {
  run: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;
  sender: { memberId: number } | { userId: string; userName: string };
  /** ما يفتحه من الملفات. أسطرها هواتف زبائن لم تُنشأ شحناتهم بعد */
  isHis: SQL | undefined;
  outletOf: (tx: Tx, merchantId: number, asked: number | null) => Promise<Outlet>;
  insert: (
    tx: Tx,
    fields: UploadedShipmentFields,
    meta: RequestMeta,
    expectedOriginBranchId: number,
  ) => Promise<{ number: string }>;
  signs: Pick<AuditEvent, "actor" | "member" | "action">;
}

export const memberUploader = (db: Db, writer: OwnShipmentsWriter, member: Member): Uploader => ({
  run: (work) => db.asMember(member, work),
  sender: { memberId: member.id },
  // صاحب الحساب يرى ملفات فريقه، والقاعدة تحجب عن غيره ما ليس له
  isHis: member.allStores
    ? undefined
    : member.storeIds.length
      ? inArray(shipmentUploads.storeId, [...member.storeIds])
      : isNull(shipmentUploads.storeId),
  outletOf: async (tx, merchantId, asked) => {
    const open = await openStores(tx, merchantId);
    const his = open.filter(({ id }) => member.allStores || member.storeIds.includes(id));
    if (asked !== null && !his.some(({ id }) => id === asked)) {
      throw invalidField("store", "ليس من متاجرك");
    }
    return outlet(open, his, asked, member.branchId);
  },
  insert: (tx, { merchantId: _, ...fields }, meta, expectedOriginBranchId) =>
    writer.insertIn(tx, member, fields, meta, {
      source: "excel",
      expectedOriginBranchId,
      goods: { photoIds: undefined },
    }),
  signs: { actor: null, member, action: "own_shipment.uploaded" },
});

/** يرفع لتاجر تخرج شحناته من فرعه، كما يضيفها واحدة واحدة */
export const staffUploader = (db: Db, writer: ShipmentWriter, actor: Actor): Uploader => ({
  run: (work) => db.asActor(actor, work),
  sender: { userId: actor.id, userName: actor.fullName },
  // زميله في الفرع يكمل ملفه. وما رفعه التاجر له وحده حتى تُنشأ شحناته
  isHis: and(isNotNull(shipmentUploads.userId), inBranches(actor, shipmentUploads.branchId)),
  outletOf: async (tx, merchantId, asked) => {
    const [merchant] = await tx
      .select({ branchId: merchants.branchId, isActive: merchants.isActive })
      .from(merchants)
      .where(and(eq(merchants.id, merchantId), merchantsInScope(actor)));
    if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
    if (!merchant.isActive) throw invalidField("merchantId", "التاجر متوقف");
    const open = await openStores(tx, merchantId);
    if (asked !== null && !open.some(({ id }) => id === asked)) {
      throw invalidField("store", "المتجر غير موجود أو متوقف");
    }
    const chosen = outlet(open, open, asked, merchant.branchId);
    const isMine = and(eq(branches.id, chosen.branchId), branchesInScope(actor));
    if ((await tx.$count(branches, isMine)) > 0) return chosen;
    throw invalidField(
      chosen.storeId === null ? "merchantId" : "store",
      "شحناته تخرج من فرع آخر، ويرفعها ذلك الفرع أو الإدارة العامة",
    );
  },
  insert: (tx, fields, _meta, expectedOriginBranchId) =>
    writer.insertIn(tx, actor, fields, { source: "excel", expectedOriginBranchId }),
  signs: { actor, action: "shipment.uploaded" },
});

type OpenStore = { id: number; branchId: number };
const openStores = (tx: Tx, merchantId: number): Promise<OpenStore[]> =>
  tx
    .select({ id: stores.id, branchId: stores.branchId })
    .from(stores)
    .where(and(eq(stores.merchantId, merchantId), eq(stores.isActive, true)));

/** يُعرف المتجر قبل القراءة: به يُعرف رقم الطلب المستعمل. ولا يُسأل عن متجر واحد */
function outlet(
  open: OpenStore[],
  his: OpenStore[],
  asked: number | null,
  merchantBranchId: number,
): Outlet {
  if (asked === null && open.length > 0 && his.length !== 1) {
    throw invalidField("store", "اختر المتجر");
  }
  const store = asked === null ? his[0] : his.find(({ id }) => id === asked);
  return { storeId: store?.id ?? null, branchId: store?.branchId ?? merchantBranchId };
}
