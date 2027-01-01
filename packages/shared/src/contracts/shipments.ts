/** الشحنات */
import { z } from "zod";
import { geoPointSchema } from "../delivery-place.ts";
import { DIRECT_OPERATIONS, OPERATION_CODES } from "../operations.ts";
import { MOST_PARCELS } from "../order-parcels.ts";
import {
  DIRECTIONS,
  ENTRY_SOURCES,
  FAILURE_REASON_CODES,
  HOLDER_TYPES,
  STATUSES,
} from "../shipment.ts";
import { SHIPMENT_COLUMN_CODES } from "../shipment-columns.ts";
import { MONEY_FILTER_CODES } from "../shipment-money.ts";
import { isShipmentNumber } from "../shipment-number.ts";
import { OUTCOME_CODES } from "../shipment-outcomes.ts";
import { GOODS_ASKS } from "../work-rules.ts";
import { WORK_STAGE_CODES } from "../work-stages.ts";
import { MOST_BULK } from "./bulk.ts";
import {
  amount,
  amountText,
  dayText,
  governorate,
  id,
  idText,
  optionalText,
  phoneSchema,
  searchText,
  text,
  writtenText,
} from "./fields.ts";
import { parcelPlaceSchema, siblingSchema } from "./order-parcels.ts";
import { parcelPhotoIds, photoSentQuery } from "./photos.ts";
import { pricingSchema } from "./prices.ts";
import { automaticStepSchema } from "./reasons.ts";
import { moneyPlace, shipmentMoneySchema } from "./shipment-money.ts";

const shipmentFields = {
  recipientName: optionalText(160),
  recipientPhone: phoneSchema,
  recipientPhone2: phoneSchema.nullable(),
  governorate,
  /** null إذا كان العنوان غير واضح. تُقبل الشحنة وتنتظر تحديد المنطقة */
  areaId: id.nullable(),
  address: text(400, 3),
  /** المبلغ الذي يدفعه الزبون، وفيه الأجرة */
  codAmount: amount,
  /** قيمة البضاعة كما يعلنها التاجر، وعليها يُحسب التعويض إذا ضاعت أو تلفت */
  declaredValue: amount.nullable(),
  pieces: z.number().int().min(1, "قطعة واحدة على الأقل").max(999),
  description: optionalText(300),
  notes: optionalText(400),
  allowOpen: z.boolean(),
};

/** ما يخص الطرد وحده من طلب في عدة طرود. الزبون وعنوانه واحد لها كلها */
export const parcelFields = {
  codAmount: shipmentFields.codAmount,
  declaredValue: shipmentFields.declaredValue,
  pieces: shipmentFields.pieces,
  description: shipmentFields.description,
};
const moreParcels = z
  .array(z.object(parcelFields).strict())
  .max(MOST_PARCELS - 1, `الطلب ${MOST_PARCELS} طرود أو أقل`);

/** يولده التطبيق لكل عملية، فإذا أُرسلت مرتين لا تُنفذ مرتين */
const requestId = z.uuid();

export const shipmentCreateBody = z.object({
  requestId,
  merchantId: id,
  /** إلزامي إذا كان للتاجر متاجر، لأن السعر قد يختلف بينها */
  storeId: id.nullable(),
  reference: optionalText(60),
  ...shipmentFields,
  photoIds: parcelPhotoIds.default([]),
  /** بقية طرود الطلب بعد هذا، لكل منها رقمه ومبلغه */
  moreParcels: moreParcels.default([]),
  /** بيننا وحدنا: لا يُطبع ولا يراه التاجر ولا المندوب */
  internalNote: optionalText(400).default(null),
});
/** طرد يزيد على طلب محفوظ. الزبون وعنوانه وأجرته كما في الطلب */
export const addParcelBody = z
  .object({ requestId, ...parcelFields, photoIds: parcelPhotoIds.default([]) })
  .strict();
/** ما يُسأل عنه من يضيف، قبل أن يملأ شيئاً. القاعدة لفرع المصدر */
export const goodsAskedQuery = z.object({ merchantId: idText, storeId: idText.optional() });
export const goodsAskedSchema = z.object({
  value: z.enum(GOODS_ASKS),
  photo: z.enum(GOODS_ASKS),
  from: z.number().int(),
  to: z.number().int(),
});
export const parcelPhotoQuery = photoSentQuery.extend({ merchantId: idText });
export const internalNoteBody = z.object({ note: optionalText(400) });
export const shipmentUpdateBody = z
  .object({
    ...shipmentFields,
    /** لازم عند تغيير منطقة محددة، لأنه يغير الأجرة */
    areaChange: z.object({
      reason: text(400, 3),
      /** إذا كان الخطأ منا لا يدفع التاجر أكثر من أجرته الأولى */
      ourMistake: z.boolean(),
      /** لازمة إذا صارت الأجرة أكبر من مبلغ الشحنة */
      merchantAgreed: z.boolean(),
    }),
  })
  .partial();

export const numberParam = z.object({
  number: z.string().refine(isShipmentNumber, "رقم الشحنة غير صحيح"),
});

export const operationBody = z.object({
  requestId,
  operation: z.enum(DIRECT_OPERATIONS),
  /** المندوب الذي تُسجل باسمه، إذا نفذها موظف الفرع عنه */
  courierId: z.uuid().optional(),
  note: optionalText(400).optional(),
  reason: z.enum(FAILURE_REASON_CODES).optional(),
  /** السبب أو تفصيله من قائمة الإدارة، ومعه معناه. وحده يكفي للتأجيل */
  reasonId: id.optional(),
  /** رفضها الزبون ودفع أجرة التوصيل كاملة. بلا مبلغ: من يسجلها قد يعدّ نقد المندوب */
  feePaid: z.boolean().optional(),
  postponedTo: z.iso.date().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const shipmentSummarySchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  /** في النظام القديم، إذا نُقلت منه */
  oldNumber: z.string().nullable(),
  merchantId: id,
  merchantName: z.string(),
  storeName: z.string().nullable(),
  recipientName: z.string().nullable(),
  /** مخفي جزئياً دائماً. كشفه طلب منفصل يُسجل */
  recipientPhone: z.string(),
  governorate,
  areaName: z.string().nullable(),
  originBranchName: z.string(),
  destinationBranchName: z.string().nullable(),
  currentBranchName: z.string(),
  pieces: z.number().int(),
  /** null حتى تُحدد المنطقة */
  fee: z.number().int().nullable(),
  /** null مخفي عمّن يعدّ نقد المندوب حتى يُعدّ */
  codAmount: z.number().int().nullable(),
  status: z.enum(STATUSES),
  direction: z.enum(DIRECTIONS),
  holderType: z.enum(HOLDER_TYPES),
  holderName: z.string().nullable(),
  /** آخر مندوب خرج بها، ولو عادت بعده إلى المخزن */
  courierName: z.string().nullable(),
  attempts: z.number().int(),
  failureReason: z.enum(FAILURE_REASON_CODES).nullable(),
  /** كما كُتب لحظة تسجيله. للتأجيل أيضاً */
  reasonText: z.string().nullable(),
  postponedTo: z.string().nullable(),
  /** ترتيبها في طلب من عدة طرود. null لما أُرسل وحده */
  parcel: parcelPlaceSchema.nullable(),
  createdAt: z.string(),
  statusChangedAt: z.string(),
});
export type ShipmentSummary = z.infer<typeof shipmentSummarySchema>;

/** الشحنة في القائمة، ومعها أين مالها ومستنداتها */
export const listedShipmentSchema = shipmentSummarySchema.extend({
  money: z.object({ ...moneyPlace, closingId: id.nullable(), payoutId: id.nullable() }),
  /** آخر رحلة حُمّلت فيها */
  tripId: id.nullable(),
  storedAt: z.string().nullable(),
});
export type ListedShipment = z.infer<typeof listedShipmentSchema>;

export const EVENT_TYPES = [
  "create",
  /** ما أعاده الزبون عند تسليم شحنة أخرى */
  "split",
  "edit",
  "call",
  "change",
  "change_answer",
  /** قُرئت موافقة التاجر للمندوب بالهاتف */
  "approval_code",
  ...OPERATION_CODES,
] as const;
export const shipmentEventSchema = z.object({
  id: z.number().int(),
  at: z.string(),
  type: z.enum(EVENT_TYPES),
  status: z.enum(STATUSES),
  actorName: z.string().nullable(),
  branchName: z.string().nullable(),
  /** فعله من يغطي هذا الفرع، وعمله في غيره */
  isCover: z.boolean(),
  reason: z.enum(FAILURE_REASON_CODES).nullable(),
  note: z.string().nullable(),
  /** أين كان المندوب، لما سجله من هاتفه */
  place: geoPointSchema.nullable(),
  details: z.record(z.string(), z.unknown()).nullable(),
});
export type ShipmentEvent = z.infer<typeof shipmentEventSchema>;

/** ما أعاده الزبون عند التسليم، وأين هو الآن */
export const shipmentPartSchema = z.object({
  number: z.string(),
  status: z.enum(STATUSES),
  description: z.string().nullable(),
});
export type ShipmentPart = z.infer<typeof shipmentPartSchema>;

export const shipmentSchema = shipmentSummarySchema.extend({
  storeId: id.nullable(),
  areaId: id.nullable(),
  address: z.string(),
  hasSecondPhone: z.boolean(),
  declaredValue: z.number().int().nullable(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  /** ملاحظتنا. null أيضاً لمن لا يدخل لوحة المكتب */
  internalNote: z.string().nullable(),
  allowOpen: z.boolean(),
  handling: z.string().nullable(),
  /** null بعد أن نستلمها: لا يعود لملصقها شأن */
  isLabelPrinted: z.boolean().nullable(),
  /** ما دفعه من أجرة التوصيل من لم يأخذها. null إذا لم يدفع، ولمن يعدّ نقد المندوب حتى يُعدّ */
  feePaid: z.number().int().nullable(),
  /** آخر رابط الزبون. لمن يرى المبلغ، لأن الصفحة تعرضه */
  trackingToken: z.string().nullable(),
  /** كُتب آخر الهاتف خطأ مرات، فتوقف البلاغ والإيصال على رابطه */
  isLinkStopped: z.boolean(),
  /** لمن يحق له رؤية الأسعار فقط */
  pricing: pricingSchema.nullable(),
  events: z.array(shipmentEventSchema),
  /** ما يستطيع هذا المستخدم فعله الآن */
  operations: z.array(z.enum(OPERATION_CODES)),
  /** ما سيحدث لها وحده بعد زيارة فشلت، إذا لم يسبقه أحد */
  automatic: automaticStepSchema.nullable(),
  editable: z.enum(["all", "address", "none"]),
  /** الشحنة التي رجعت هذه منها، وما رجع من هذه */
  splitFrom: z.string().nullable(),
  parts: z.array(shipmentPartSchema),
  /** بقية طرود طلبها */
  siblings: z.array(siblingSchema),
  /** شركة التوصيل التي هي عندها أو سلّمتها، ورقمها هناك */
  carrier: z.object({ id, name: z.string(), number: z.string().nullable() }).nullable(),
  money: shipmentMoneySchema,
});
export type Shipment = z.infer<typeof shipmentSchema>;

export const operationResultSchema = z.object({
  number: z.string(),
  status: z.enum(STATUSES),
  direction: z.enum(DIRECTIONS),
  holderName: z.string().nullable(),
});
export const phonesSchema = z.object({ phone: z.string(), phone2: z.string().nullable() });
export type Phones = z.infer<typeof phonesSchema>;

/** أعمدة يختارها للشاشة وللملف، بترتيبها. بلا اختيار: أعمدة كل واحد منهما */
export const shipmentColumnsText = z
  .string()
  .transform((codes) => [...new Set(codes.split(","))])
  .pipe(z.array(z.enum(SHIPMENT_COLUMN_CODES, "عمود غير معروف")));

/** المطلوب ما ليس له متجر، أو ما لم يخرج به مندوب */
export const NO_ONE = "none";

/** مؤجلة إلى موعد فات، أو إلى اليوم، أو إلى ما بعده */
export const POSTPONED = ["past", "today", "later"] as const;

export const shipmentListQuery = z.object({
  /** رقم الشحنة أو الوصل أو الهاتف أو اسم التاجر */
  q: searchText,
  status: z.enum(STATUSES).optional(),
  direction: z.enum(DIRECTIONS).optional(),
  merchantId: idText.optional(),
  branchId: idText.optional(),
  /** الموجودة في هذا الفرع الآن، وليس كل ما مر به */
  atBranchId: idText.optional(),
  regionId: idText.optional(),
  stationId: idText.optional(),
  /** الشحنات التي بعهدة هذا المندوب الآن */
  courierId: z.uuid().or(z.literal(NO_ONE)).optional(),
  needsArea: z.stringbool().optional(),
  /** سيأخذها المندوب من تاجرها، ولم يُسجَّل أن ملصقها خرج من الطابعة */
  unprinted: z.stringbool().optional(),
  /** سُلّمت خارج دوام المندوب، وتنتظر توضيح المشرف */
  offHours: z.stringbool().optional(),
  late: z.stringbool().optional(),
  /** لم تنته بعد */
  open: z.stringbool().optional(),
  /** أدخلها السائل بيده لا من ملف، ولم تُلغَ */
  mine: z.stringbool().optional(),
  governorate: governorate.optional(),
  fromBranchId: idText.optional(),
  toBranchId: idText.optional(),
  /** دخلت مخزن هذا الفرع يوماً، ولو خرجت منه */
  passedBranchId: idText.optional(),
  /** أيام بتوقيت بغداد، واليوم الأخير داخل فيها */
  createdFrom: dayText.optional(),
  createdTo: dayText.optional(),
  deliveredFrom: dayText.optional(),
  deliveredTo: dayText.optional(),
  storedFrom: dayText.optional(),
  storedTo: dayText.optional(),
  /** آخر تغيير لمرحلتها */
  movedFrom: dayText.optional(),
  movedTo: dayText.optional(),
  postponed: z.enum(POSTPONED).optional(),
  /** مفتوحة ولم تتحرك منذ هذه الأيام */
  idleDays: z.coerce.number().int().min(1).max(365).optional(),
  /** في المخزن منذ أكثر من هذه الساعات من آخر تغيير للمرحلة، كما في تنبيه الفرع */
  idleHours: z.coerce.number().int().min(1).max(720).optional(),
  /** مع المندوب منذ أكثر من هذه الساعات. من خروجها، ولو نُقلت بعده إلى مندوب آخر */
  withCourierHours: z.coerce.number().int().min(1).max(720).optional(),
  reason: z.enum(FAILURE_REASON_CODES).optional(),
  /** سبب أو تفصيل من قائمة الإدارة. السبب يجمع كل تفصيله */
  reasonId: idText.optional(),
  minAttempts: z.coerce.number().int().min(1).max(20).optional(),
  minAmount: amountText.optional(),
  maxAmount: amountText.optional(),
  money: z.enum(MONEY_FILTER_CODES).optional(),
  /** أرقام المستندات: دفعة التاجر، وإقفال المندوب، والرحلة التي حُمّلت فيها */
  payoutId: idText.optional(),
  closingId: idText.optional(),
  tripId: idText.optional(),
  /** ما تفتحه أرقام التقارير: كل رقم فيها هو عدد هذه القائمة بهذه الشروط */
  outcome: z.enum(OUTCOME_CODES).optional(),
  /** لم تنته، ومن الدور عليه واحد في كل مرحلة */
  stage: z.enum(WORK_STAGE_CODES).optional(),
  /** سُلّمت كلها أو جزء منها أو أُعيدت لتاجرها في هذه الأيام */
  endedFrom: dayText.optional(),
  endedTo: dayText.optional(),
  storeId: idText.or(z.literal(NO_ONE)).optional(),
  fromRegionId: idText.optional(),
  /** خرجت من إقليم أو تصل إليه */
  touchesRegionId: idText.optional(),
  /** آخر يوم خرجت فيه من المخزن، ومن خرج بها */
  outFrom: dayText.optional(),
  outTo: dayText.optional(),
  lastCourierId: z.uuid().or(z.literal(NO_ONE)).optional(),
  /** سجل هذا المندوب أنها لم تُسلّم، ولو سلّمها غيره بعده */
  failedBy: z.uuid().optional(),
  failedFrom: dayText.optional(),
  failedTo: dayText.optional(),
  /** اتصل بشأنها هذا الموظف في هذه الأيام */
  calledBy: z.uuid().optional(),
  calledFrom: dayText.optional(),
  calledTo: dayText.optional(),
  source: z.enum(ENTRY_SOURCES).optional(),
  /** موظفنا الذي أدخلها، أو ما لم يدخله موظف عندنا */
  enteredBy: z.uuid().or(z.literal(NO_ONE)).optional(),
  /** عند التاجر أو مع من يستلم منه */
  notStored: z.stringbool().optional(),
  /** رقم شحنة: كل ما لزبونها من متجرها نفسه في محافظتها، بلا ما أُلغي ولا ما رجع جزءاً */
  sameAs: writtenText().toUpperCase().max(30).optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
/** ما يضيّق القائمة، بلا الصفحة */
export const shipmentFiltersQuery = shipmentListQuery.omit({ cursor: true });
export type ShipmentFilters = z.output<typeof shipmentFiltersQuery>;

/** تحقق من الأرقام الملصقة دون إرجاع ملفات الزبائن أو سبب استبعاد أي رقم. */
const selectionNumbers = z
  .array(z.string().max(40).refine(isShipmentNumber, "رقم شحنة غير صحيح"))
  .max(MOST_BULK);
export const shipmentSelectionBody = z.strictObject({
  numbers: selectionNumbers.min(1),
  expectedUserId: z.uuid(),
});
export const shipmentSelectionSchema = z.object({ numbers: selectionNumbers });
export type ShipmentSelection = z.infer<typeof shipmentSelectionSchema>;

/** أكثر ما نعدّه. فوقه نقول «أكثر من» ولا نقرأ الأرشيف كله */
export const COUNTED_SHIPMENTS = 10_000;
export const shipmentTotalsSchema = z.object({
  count: z.number().int(),
  /** في القائمة أكثر من COUNTED_SHIPMENTS */
  isMore: z.boolean(),
  /** مجموع مبالغها. null إذا لم تُعدّ كلها */
  amount: z.number().int().nullable(),
  /** ما لا يدخل في المجموع لأن نقده لم يُعدّ بعد */
  hidden: z.number().int(),
});
export type ShipmentTotals = z.infer<typeof shipmentTotalsSchema>;
export const shipmentListSchema = z.object({
  items: z.array(listedShipmentSchema),
  nextCursor: z.number().int().nullable(),
});
export type ShipmentList = z.infer<typeof shipmentListSchema>;

export const LABELS_AT_ONCE = 500;
/** ما يُطبع بأرقامه مرة واحدة: الأرقام في الرابط */
export const LABELS_BY_NUMBER = 100;
const labelNumbers = z
  .string()
  .transform((v) => [...new Set(v.split(","))])
  .refine((v) => v.length <= LABELS_BY_NUMBER, `${LABELS_BY_NUMBER} ملصق كحد أقصى`)
  .refine((v) => v.every(isShipmentNumber), "رقم شحنة غير صحيح");
/**
 * label بقياس 100×150 ملم وsquare بقياس 100×100، ملصق لكل صفحة في طابعة الملصقات. وa4 لمن عنده طابعة
 * عادية: أربعة ملصقات في الورقة تُقص. تطلبه أيضاً نسخ التطبيق المنشورة، فلا يُحذف
 */
export const LABEL_PAPERS = ["label", "square", "a4"] as const;
export type LabelPaper = (typeof LABEL_PAPERS)[number];
const paper = z.enum(LABEL_PAPERS).default("label");
export const labelsQuery = z.object({ numbers: labelNumbers, paper });
/** أيّ هذه لم يُسجَّل بعد أن ملصقها طُبع، فلا يُسأل عن غيرها */
export const waitingLabelsQuery = z.object({ numbers: labelNumbers });
export const waitingLabelsSchema = z.object({ numbers: z.array(z.string()) });
export type WaitingLabels = z.infer<typeof waitingLabelsSchema>;
/** بلا أرقام: كل ما سيأخذه المندوب من متاجره، أو من واحد منها. ما أبقاه عنده لا يُطبع إلا برقمه */
export const ownLabelsQuery = z.object({
  numbers: labelNumbers.optional(),
  storeId: idText.optional(),
  paper,
});
