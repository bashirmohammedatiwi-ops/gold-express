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
import { MOST_GOODS_LINES } from "../merchant-shop.ts";
import { OWN_PLACE_CODES, OWN_STEP_CODES } from "../own-place.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { isShipmentNumber } from "../shipment-number.ts";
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
import { PARCEL_SIZES } from "./merchant-presets.ts";
import { ownerProof } from "./merchant-team.ts";
import { ownSiblingSchema, parcelPlaceSchema } from "./order-parcels.ts";
import { DUE_PLACES } from "./payouts.ts";
import { parcelPhotoIds, photoSchema } from "./photos.ts";
import { addParcelBody, LABELS_AT_ONCE, shipmentCreateBody } from "./shipments.ts";

const fields = shipmentCreateBody.omit({
  ...{ requestId: true, merchantId: true, reference: true },
  ...{ photoIds: true, internalNote: true, moreParcels: true },
});
const ownFields = {
  ...fields.shape,
  /** لا تمحو النسخ القديمة تعليمات المناولة إن عدّلت العنوان فقط. */
  fragile: z.boolean().optional(),
  parcelSize: z.enum(PARCEL_SIZES).nullable().optional(),
  /** المنطقة من القائمة دائماً. العنوان غير الواضح نسأل عنه التاجر نفسه، وهو هنا */
  areaId: id,
  recipientName: text(160, 2),
  /** من بضاعته المحفوظة. السيرفر يكتب منها description، فتظهر على الملصق وفي كل مكان */
  goods: z
    .array(z.object({ goodId: id, count: z.number().int().min(1).max(999) }).strict())
    .max(MOST_GOODS_LINES, `اختر ${MOST_GOODS_LINES} نوعاً أو أقل`)
    .default([]),
};
interface Written {
  codAmount: number;
  declaredValue: number | null;
  description: string | null;
  goods: readonly { goodId: number }[];
}
const checkWritten = (written: Written, ctx: z.RefinementCtx): void => {
  const { codAmount, declaredValue, description, goods } = written;
  if (goods.length > 0 && description !== null) {
    ctx.addIssue({
      ...{ code: "custom", path: ["description"] },
      message: "اختر من بضاعتك أو اكتبها، لا الاثنين",
    });
  }
  if (new Set(goods.map(({ goodId }) => goodId)).size < goods.length) {
    ctx.addIssue({ code: "custom", path: ["goods"], message: "بضاعة مكررة. اجمعها في سطر واحد" });
  }
  checkAmounts({ codAmount, declaredValue }, ctx);
};
function checkAmounts(
  { codAmount, declaredValue }: Pick<Written, "codAmount" | "declaredValue">,
  ctx: z.RefinementCtx,
  at: (string | number)[] = [],
): void {
  const amount = amountProblem(codAmount);
  if (amount) ctx.addIssue({ code: "custom", path: [...at, "codAmount"], message: amount });
  const value = amount ? null : valueProblem(codAmount, declaredValue);
  if (value) ctx.addIssue({ code: "custom", path: [...at, "declaredValue"], message: value });
}

export const ownShipmentBody = z
  .object({
    requestId: z.uuid(),
    channelId: id.nullable().optional(),
    reference: optionalText(60),
    ...ownFields,
    /** تغيب من نسخة لا تعرفها، فتُقبل الشحنة بلا صورة ولو كانت لازمة */
    photoIds: parcelPhotoIds.optional(),
    /** بقية طرود الطلب بعد هذا، لكل منها رقمه ومبلغه */
    moreParcels: shipmentCreateBody.shape.moreParcels,
  })
  .superRefine((written, ctx) => {
    checkWritten(written, ctx);
    for (const [i, parcel] of written.moreParcels.entries())
      checkAmounts(parcel, ctx, ["moreParcels", i]);
  });
/** طرد نسيه، يزيد على طلب ما زال عنده */
export const ownParcelBody = addParcelBody.superRefine((parcel, ctx) => checkAmounts(parcel, ctx));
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
  .superRefine(checkWritten);

export const ownNextSchema = z.object({ step: z.enum(OWN_STEP_CODES), text: z.string() });

export const ownShipmentSummarySchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  oldNumber: z.string().nullable(),
  fragile: z.boolean(),
  parcelSize: z.enum(PARCEL_SIZES).nullable(),
  recipientName: z.string().nullable(),
  /** كامل: هو زبون التاجر، وموظفه يتصل به */
  recipientPhone: z.string(),
  governorate,
  areaName: z.string().nullable(),
  storeName: z.string().nullable(),
  codAmount: z.number().int(),
  title: z.string(),
  tone: z.enum(OWN_TONES),
  /** أين هي الآن، بكلمة، ومعها نصها لنسخة من التطبيق لا تعرف الرمز */
  place: z.enum(OWN_PLACE_CODES),
  placeText: z.string(),
  /** ما يفعله هذا الموظف بها الآن. null: لا شيء عليه */
  next: ownNextSchema.nullable(),
  /** أبقاها عنده فلا يأخذها المندوب، وخرج ملصقها. لما لم نستلمه بعد وحده */
  isHeldBack: z.boolean(),
  isPrinted: z.boolean(),
  /** خطوتها بين التاجر والزبون. null إذا لم تعد تمشي إليه */
  stage: z.enum(OWN_STAGE_CODES).nullable(),
  need: z.enum(OWN_NEED_CODES).nullable(),
  postponedTo: z.string().nullable(),
  /** المندوب الذي هي معه في الطريق إلى الزبون */
  courierName: z.string().nullable(),
  /** ترتيبها في طلب من عدة طرود. null لما أُرسل وحده */
  parcel: parcelPlaceSchema.nullable(),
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
  code: ownerProof.optional(),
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

const ownBackSchema = z.object({
  why: z.string().nullable(),
  /** ما دفعه الزبون من أجرة توصيله. null لمن لا يرى الأجرة */
  paidByCustomer: z.number().int().nullable(),
  /** أجرة رجوعه على التاجر: المحسوبة إن رجع، وإلا ما يُحسب عند رجوعه. null حتى تنتهي بقية طرود طلبه */
  owed: z.number().int().nullable(),
  isCharged: z.boolean(),
});
const ownShipmentDueSchema = z.object({
  place: z.enum(DUE_PLACES),
  /** الكشف الذي هو فيه، أو دُفع فيه */
  payoutId: id.nullable(),
});
export const ownShipmentSchema = ownShipmentSummarySchema.extend({
  channelId: id.nullable(),
  channelName: z.string().nullable(),
  storeId: id.nullable(),
  areaId: id.nullable(),
  address: z.string(),
  recipientPhone2: z.string().nullable(),
  declaredValue: z.number().int().nullable(),
  pieces: z.number().int(),
  description: z.string().nullable(),
  /** ما اختاره من بضاعته. فارغة إذا كتب الوصف بنفسه، أو غيّره أحد بعدها */
  goods: z.array(z.object({ goodId: id, name: z.string(), count: z.number().int() })),
  notes: z.string().nullable(),
  allowOpen: z.boolean(),
  /** null لمن لا يرى الأجرة. والصافي معها، لأن الفرق بين المبلغين يكشفها */
  fee: z.number().int().nullable(),
  net: z.number().int().nullable(),
  /** بقية طرود طلبها */
  siblings: z.array(ownSiblingSchema),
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
  /** لما يرجع إليه أو رجع: لماذا، وكم عليه. null لغيره */
  back: ownBackSchema.nullable(),
  /** أين مال ما وصل، كما في صفحة المال. null قبل أن يصل، ولمن لا يرى المال، ولمن يستلم غيره ماله */
  due: ownShipmentDueSchema.nullable(),
});
export type OwnShipment = z.infer<typeof ownShipmentSchema>;

/** ما يفتحه عدد من الأعداد: ثلاثة لما هو عند التاجر، و«اليوم» لما وصل اليوم، و«الراجع» كما في التقرير */
export const OWN_MARKS = [
  "going",
  "held_back",
  "unprinted",
  "today",
  "returned",
  "created",
] as const;
export type OwnMark = (typeof OWN_MARKS)[number];
export const OWN_ORDER_SORTS = [
  "reference",
  "area",
  "governorate",
  "codAmount",
  "createdAt",
] as const;
export type OwnOrderSort = (typeof OWN_ORDER_SORTS)[number];
export const ownShipmentListQuery = z.object({
  channel: z.union([z.literal("none"), idText]).optional(),
  /** غيابه يبقي ترتيب المعرّفات الأصلي للتطبيق والروابط القديمة */
  sort: z.enum(OWN_ORDER_SORTS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  view: z.enum(OWN_VIEW_CODES).default("running"),
  /** مع واحد من الثلاثة لا يُنظر إلى view */
  place: z.enum(OWN_PLACE_CODES).optional(),
  mark: z.enum(OWN_MARKS).optional(),
  reason: z.enum(FAILURE_REASON_CODES).optional(),
  storeId: idText.optional(),
  governorate: governorate.optional(),
  /** أيام إضافتها، ويدخل الأول والأخير */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** اسم الزبون أو هاتفه أو رقم الشحنة. معه لا يُنظر إلى القسم ولا إلى المكان */
  q: searchText,
  /** ما قرأته كاميرته من الملصق أو الوصل. معه تُعاد شحنات هذا الرقم وحدها */
  code: text(120).optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
/** جرد يدوي محدود بالأرقام. يطابق الخادم الدفعة بترتيبها دون إرجاع أي بيانات عن الزبائن. */
export const MAX_PAPERS = 50;
export const ownPaperCheckBody = z.strictObject({
  storeId: id.nullable(),
  codes: z.array(text(120)).min(1).max(MAX_PAPERS),
});
export const ownPaperMatches = z.array(
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("matched"), number: z.string() }),
    z.object({ status: z.literal("unknown") }),
    z.object({ status: z.literal("many") }),
  ]),
);
export type OwnPaperMatches = z.infer<typeof ownPaperMatches>;

export const ownShipmentListSchema = z.object({
  items: z.array(ownShipmentSummarySchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnShipmentList = z.infer<typeof ownShipmentListSchema>;

export const ownShipmentCountsSchema = z.object({
  needs: z.number().int(),
  running: z.number().int(),
  /** place=back */
  returning: z.number().int(),
  /** place=arrived&mark=today */
  deliveredToday: z.number().int(),
  /** الجارية بمكانها: مجموعها running */
  yours: z.number().int(),
  company: z.number().int(),
  courier: z.number().int(),
  /** مما عنده: ما أبقاه، وما سيأخذه المندوب بلا ملصق */
  heldBack: z.number().int(),
  unprinted: z.number().int(),
});
export type OwnShipmentCounts = z.infer<typeof ownShipmentCountsSchema>;

/** ما يُحدد بأرقامه مرة واحدة، من شحناته التي لم نستلمها */
const readyNumbers = z
  .array(z.string().refine(isShipmentNumber, "رقم شحنة غير صحيح"))
  .min(1)
  .max(LABELS_AT_ONCE);
export const holdBackBody = z.object({ numbers: readyNumbers, isHeldBack: z.boolean() }).strict();
/** قال من طبع إن الملصقات خرجت. فتح الملف وحده لا يعني ذلك */
export const labelsPrintedBody = z.object({ numbers: readyNumbers }).strict();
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
