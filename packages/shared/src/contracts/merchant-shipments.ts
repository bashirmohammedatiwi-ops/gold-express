/** شحنات التاجر في تطبيقه. ما لا يحق للموظف معرفته يصل null، ولا يصل مخفياً في الشاشة وحدها */
import { z } from "zod";
import { CHANGE_KINDS, CHANGE_WAYS } from "../changes.ts";
import {
  amountProblem,
  OWN_NEED_CODES,
  OWN_STAGE_CODES,
  OWN_TONES,
  OWN_VIEW_CODES,
  valueProblem,
} from "../merchant-shipment.ts";
import { ownAmountSchema } from "./amounts.ts";
import {
  governorate,
  id,
  idText,
  optionalText,
  phoneClock,
  phoneSchema,
  searchText,
  text,
} from "./fields.ts";
import { phoneCode } from "./merchant-team.ts";
import { parcelPhotoIds, photoSchema } from "./photos.ts";
import { shipmentCreateBody } from "./shipments.ts";

const fields = shipmentCreateBody.omit({
  ...{ requestId: true, merchantId: true, reference: true },
  ...{ photoIds: true, internalNote: true },
});
const ownFields = {
  ...fields.shape,
  /** المنطقة من القائمة دائماً. العنوان غير الواضح نسأل عنه التاجر نفسه، وهو هنا */
  areaId: id,
  recipientName: text(160, 2),
};
interface Amounts {
  codAmount: number;
  declaredValue: number | null;
}
const checkAmounts = ({ codAmount, declaredValue }: Amounts, ctx: z.RefinementCtx): void => {
  const amount = amountProblem(codAmount);
  if (amount) ctx.addIssue({ code: "custom", path: ["codAmount"], message: amount });
  const value = amount ? null : valueProblem(codAmount, declaredValue);
  if (value) ctx.addIssue({ code: "custom", path: ["declaredValue"], message: value });
};

export const ownShipmentBody = z
  .object({
    requestId: z.uuid(),
    reference: optionalText(60),
    ...ownFields,
    /** تغيب من نسخة لا تعرفها، فتُقبل الشحنة بلا صورة ولو كانت لازمة */
    photoIds: parcelPhotoIds.optional(),
  })
  .superRefine(checkAmounts);
/** كتبها بلا إنترنت، ولما وصل هاتفه كان قد خرج من عمله */
export const lateShipmentBody = z.object({
  /** writerPass من حساب كاتبها، كما كانت حين كتبها */
  pass: z.string().max(80),
  writtenAt: phoneClock,
  shipment: ownShipmentBody,
});
/** ما ينتظر قرار صاحب الحساب منها */
export const lateShipmentSchema = z.object({
  id,
  memberName: z.string(),
  writtenAt: z.string(),
  storeName: z.string().nullable(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  governorate,
  areaName: z.string(),
  address: z.string(),
  codAmount: z.number().int(),
  pieces: z.number().int(),
});
export type LateShipment = z.infer<typeof lateShipmentSchema>;
/** قبل أن نستلمها. يُرسل النموذج كاملاً */
export const ownShipmentEditBody = z
  .object({ reference: optionalText(60), ...ownFields })
  .omit({ storeId: true })
  .superRefine(checkAmounts);

export const ownShipmentSummarySchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  oldNumber: z.string().nullable(),
  recipientName: z.string().nullable(),
  /** كامل: هو زبون التاجر، وموظفه يتصل به */
  recipientPhone: z.string(),
  governorate,
  areaName: z.string().nullable(),
  storeName: z.string().nullable(),
  codAmount: z.number().int(),
  title: z.string(),
  tone: z.enum(OWN_TONES),
  /** خطوتها بين التاجر والزبون. null إذا لم تعد تمشي إليه */
  stage: z.enum(OWN_STAGE_CODES).nullable(),
  need: z.enum(OWN_NEED_CODES).nullable(),
  postponedTo: z.string().nullable(),
  /** المندوب الذي هي معه في الطريق إلى الزبون */
  courierName: z.string().nullable(),
  createdAt: z.string(),
  statusChangedAt: z.string(),
});
export type OwnShipmentSummary = z.infer<typeof ownShipmentSummarySchema>;

export const ownShipmentStepSchema = z.object({
  at: z.string(),
  title: z.string(),
  /** فرعنا الذي كانت فيه، أو موظف التاجر الذي فعلها */
  by: z.string().nullable(),
});
export type OwnShipmentStep = z.infer<typeof ownShipmentStepSchema>;

/** تغيير طُلب بعد أن صارت الشحنة عندنا، كما يراه التاجر */
export const ownChangeSchema = z.object({
  id,
  kind: z.enum(CHANGE_KINDS),
  before: z.string().nullable(),
  after: z.string().nullable(),
  /** أين وصل، بكلام جاهز */
  text: z.string(),
  tone: z.enum(["waiting", "bad"]),
  mayWithdraw: z.boolean(),
});
export type OwnChange = z.infer<typeof ownChangeSchema>;
export const ownChangeOptionSchema = z.object({
  kind: z.enum(CHANGE_KINDS),
  way: z.enum(CHANGE_WAYS),
  why: z.string().nullable(),
});

/** حدود الموعد. until يكون null إذا انتهت أيام التأجيل */
export const ownChangeDatesSchema = z.object({
  from: z.string(),
  until: z.string().nullable(),
});

const wanted = z.object({
  /** يولده التطبيق، فإذا أُرسل مرتين لا يُسجل تغييران */
  requestId: z.uuid(),
  reason: optionalText(400),
  /** وصل هاتف صاحب الحساب. لما لا يُنفذ بغيره */
  code: phoneCode.optional(),
  /** لا يصله الرمز، فيقرر موظف */
  toStaff: z.boolean().default(false),
});
export const ownChangeBody = z.discriminatedUnion("kind", [
  wanted.extend({ kind: z.literal("date"), value: z.iso.date("اختر الموعد") }),
  wanted.extend({ kind: z.literal("address"), value: text(300, 3) }),
  wanted.extend({ kind: z.literal("phone"), value: phoneSchema }),
  wanted.extend({ kind: z.literal("phone2"), value: phoneSchema }),
  wanted.extend({ kind: z.literal("note"), value: text(500) }),
  wanted.extend({ kind: z.literal("cancel"), value: z.null() }),
]);
export type OwnChangeBody = z.output<typeof ownChangeBody>;
/** آخر رقمين من هاتف صاحب الحساب، ليُعرف أين وصل الرمز */
export const codeSentSchema = z.object({ tail: z.string() });

export const ownShipmentSchema = ownShipmentSummarySchema.extend({
  storeId: id.nullable(),
  areaId: id.nullable(),
  address: z.string(),
  recipientPhone2: z.string().nullable(),
  declaredValue: z.number().int().nullable(),
  pieces: z.number().int(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  allowOpen: z.boolean(),
  /** null لمن لا يرى الأجرة. والصافي معها، لأن الفرق بين المبلغين يكشفها */
  fee: z.number().int().nullable(),
  net: z.number().int().nullable(),
  steps: z.array(ownShipmentStepSchema),
  /** رسالة جاهزة لزبونه بحال شحنته */
  customerText: z.string().nullable(),
  /** يعدّلها ويلغيها هو الآن، بلا سؤال أحد */
  mayEdit: z.boolean(),
  /** وصلت إلينا، فله أن يبلّغ عن مشكلة فيها */
  mayReport: z.boolean(),
  /** لم نستلمها بعد، فعليها ملصق يُطبع */
  mayPrint: z.boolean(),
  /** ما صوّره من الطرد قبل أن يسلّمه، وهل يضيف صورة الآن */
  photos: z.array(photoSchema),
  mayPhoto: z.boolean(),
  /** ما لم ينتهِ من التغييرات، وآخر ما تعذر منها */
  changes: z.array(ownChangeSchema),
  /** ما يستطيع طلبه الآن. فارغة لمن لا يطلب، ولمن يعدّلها بنفسه */
  options: z.array(ownChangeOptionSchema),
  dates: ownChangeDatesSchema,
  amount: ownAmountSchema,
});
export type OwnShipment = z.infer<typeof ownShipmentSchema>;

export const ownShipmentListQuery = z.object({
  view: z.enum(OWN_VIEW_CODES).default("running"),
  /** اسم الزبون أو هاتفه أو رقم الشحنة. معه لا يُنظر إلى view */
  q: searchText,
  /** ما قرأته كاميرته من الملصق أو الوصل. معه تُعاد شحنات هذا الرقم وحدها */
  code: text(120).optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const ownShipmentListSchema = z.object({
  items: z.array(ownShipmentSummarySchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnShipmentList = z.infer<typeof ownShipmentListSchema>;

export const ownShipmentCountsSchema = z.object({
  needs: z.number().int(),
  running: z.number().int(),
  returning: z.number().int(),
  deliveredToday: z.number().int(),
});
export type OwnShipmentCounts = z.infer<typeof ownShipmentCountsSchema>;

/** goodsAskedSchema لمتجره */
export const ownGoodsAskedQuery = z.object({ storeId: idText.optional() });

export const ownQuoteBody = z.object({ storeId: id.nullable(), areaId: id });
export const ownQuoteSchema = z.object({ fee: z.number().int() });

export const ownAreaSchema = z.object({ id, name: z.string(), governorate });

export const messageBody = z.object({ text: text(2000) });
/** ما فيه شك يصل null، ويكتبه الموظف */
export const messageReadingSchema = z.object({
  name: z.string().nullable(),
  phone: z.string().nullable(),
  phone2: z.string().nullable(),
  governorate: governorate.nullable(),
  areaId: id.nullable(),
  landmark: z.string().nullable(),
  codAmount: z.number().int().nullable(),
});
