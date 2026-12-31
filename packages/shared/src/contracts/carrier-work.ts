/** شركات التوصيل كما يعمل معها المخزن والمتابعة: القائمة، وتأكيد العدد، والنتائج */
import { z } from "zod";
import {
  CARRIER_BATCH_STATUSES,
  CARRIER_MEANING_CODES,
  CARRIER_PARCEL_STATUS_CODES,
} from "../carriers.ts";
import { FAILURE_REASON_CODES, STATUSES } from "../shipment.ts";
import { amount, id, idText, instant, optionalText, text } from "./fields.ts";

const inBranch = { branchId: id };
export const carrierWorkQuery = z.object({ branchId: idText });
export const carrierScanBody = z.object({ ...inBranch, code: text(120) });

const parcel = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  codAmount: z.number().int(),
});
export type CarrierShelfParcel = z.infer<typeof parcel>;
export const carrierBatchParcelSchema = parcel.extend({
  status: z.enum(CARRIER_PARCEL_STATUS_CODES),
  theirNumber: z.string().nullable(),
  sendError: z.string().nullable(),
});
export type CarrierBatchParcel = z.infer<typeof carrierBatchParcelSchema>;
export const carrierBatchSchema = z.object({
  id,
  carrierId: id,
  carrierName: z.string(),
  branchId: id,
  branchName: z.string(),
  status: z.enum(CARRIER_BATCH_STATUSES),
  openedByName: z.string(),
  openedAt: instant,
  givenAt: instant.nullable(),
  receiverName: z.string().nullable(),
  parcels: z.array(carrierBatchParcelSchema),
});
export type CarrierBatch = z.infer<typeof carrierBatchSchema>;

export const carrierWorkSchema = z.object({
  name: z.string(),
  /** ما مُسح ولم يُسلَّم بعد */
  open: carrierBatchSchema.nullable(),
  /** سُلّمت وتنتظر تأكيد الشركة */
  given: z.array(carrierBatchSchema),
  /** في المخزن، ومن محافظات هذه الشركة */
  ready: z.array(parcel),
  readyCount: z.number().int(),
  /** في محافظاتها ولا تُسلَّم لها، ولماذا */
  barred: z.array(parcel.extend({ why: z.string() })),
  /** تقول إنها أعادتها، ولم نمسحها بعد. الأقدم أولاً */
  sentBack: z.array(parcel.extend({ saidAt: instant })),
  sentBackCount: z.number().int(),
});
export type CarrierWork = z.infer<typeof carrierWorkSchema>;

/** عمل المخزن مع كل شركة: ما على الرف لها، وما في قائمتها، وما خرج ولم تؤكده */
export const carrierWaitingSchema = z.object({
  items: z.array(
    z.object({
      id,
      name: z.string(),
      ready: z.number().int(),
      listed: z.number().int(),
      given: z.number().int(),
      sentBack: z.number().int(),
    }),
  ),
});
export type CarrierWaiting = z.infer<typeof carrierWaitingSchema>["items"][number];

/** ما رآه الماسح: الشحنة، ورقمها عندها إن وصل */
export const carrierScannedSchema = z.object({ batchId: id, parcel: carrierBatchParcelSchema });
export type CarrierScanned = z.infer<typeof carrierScannedSchema>;

export const carrierNumberBody = z.object({ number: text(40) });
export const carrierGiveBody = z.object({ receiverName: text(120, 2) });
/** null كل ما بقي في القائمة */
export const carrierConfirmBody = z.object({
  numbers: z.array(text(40)).min(1).max(500).nullable(),
  confirmedBy: text(120, 2),
});

/** خبر يسجله موظف عن شركة بلا نظام، أو سألها بالهاتف */
export const carrierResultBody = z
  .object({
    requestId: z.uuid(),
    number: text(40),
    meaning: z.enum(CARRIER_MEANING_CODES).exclude(["ignored", "received", "moving"]),
    reason: z.enum(FAILURE_REASON_CODES).nullable(),
    postponedTo: z.iso.date().nullable(),
    /** ما قبضته كما تقول */
    amount: amount.nullable(),
    note: optionalText(400),
  })
  .refine(({ meaning, reason }) => (meaning === "failed") === (reason !== null), {
    message: "اختر سبب التعذر",
    path: ["reason"],
  });

/** لم يوافق التاجر على القسم بعد: يُحفظ الخبر، ويصير سؤاله مهمة للمتابعة */
export const carrierRecordedSchema = z.object({ asksMerchant: z.boolean() });
export type CarrierRecorded = z.infer<typeof carrierRecordedSchema>;

export const CARRIER_PARCEL_FILTERS = {
  held: "بعهدتها",
  silent: "بلا خبر منذ يوم",
  returning: "راجعة إلينا",
  sent_back: "تقول أعادتها",
  ended: "انتهت",
} as const;
export type CarrierParcelFilter = keyof typeof CARRIER_PARCEL_FILTERS;
export const carrierParcelsQuery = z.object({
  filter: z.enum(["held", "silent", "returning", "sent_back", "ended"]).default("held"),
  cursor: idText.optional(),
});
export const carrierParcelSchema = parcel.extend({
  id,
  theirNumber: z.string().nullable(),
  status: z.enum(STATUSES),
  branchName: z.string(),
  confirmedAt: instant.nullable(),
  heardAt: instant.nullable(),
  /** آخر ما قالته بلغتها */
  lastCode: z.string().nullable(),
  isReturning: z.boolean(),
});
export type CarrierParcel = z.infer<typeof carrierParcelSchema>;
export const carrierParcelsSchema = z.object({
  items: z.array(carrierParcelSchema),
  nextCursor: z.number().int().nullable(),
});
