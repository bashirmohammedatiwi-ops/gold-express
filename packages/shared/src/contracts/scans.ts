/** محطة المسح: عمل واحد يُفتح مرة، ثم تُمسح فيه الشحنات والأكياس */
import { z } from "zod";
import { parcelChoiceSchema } from "./error.ts";
import { id, idText, optionalText, text } from "./fields.ts";

export const SCAN_KINDS = [
  "receive",
  "back",
  "load",
  "arrive",
  "go_out",
  "hand_over",
  "keep",
  "bag",
  "unbag",
  "to_merchant",
  "stocktake",
] as const;
export type ScanKind = (typeof SCAN_KINDS)[number];
export const SCAN_KIND_LABELS: Record<ScanKind, string> = {
  receive: "إدخال المخزن",
  back: "رجوع للمخزن",
  load: "تحميل للنقل",
  arrive: "وصول الفرع",
  go_out: "خروج للتوصيل",
  hand_over: "نقل إلى مندوب آخر",
  keep: "الباقي مع المندوب",
  bag: "تعبئة كيس",
  unbag: "إخراج من كيس",
  to_merchant: "تسليم الراجع للتاجر",
  stocktake: "جرد المخزن",
};
/** أسباب رفض المسحة، غير ما ترفضه قواعد الشحنة نفسها */
export const SCAN_REFUSALS = {
  unknown_code: "هذه ليست من شحنات هذا النظام",
  many_matches: "الرقم لأكثر من شحنة. امسح ملصقنا",
  choose_parcel: "الرقم لأكثر من شحنة. أيها أمامك؟",
  is_it_this: "هذا رقم وصل، وليس ملصقنا. هل هذه هي التي أمامك؟",
  already_scanned: "مُسحت قبل قليل",
  not_on_trip: "ليست من شحنات هذه الرحلة",
  other_trip: "في رحلة أخرى. هل تستلمها الآن؟",
  other_courier: "بعهدة مندوب آخر",
  other_merchant: "لتاجر آخر",
  must_return: "تعود إلى المخزن، ولا تبقى مع المندوب",
  over_limit: "تجاوز المندوب حد ما يبقى معه",
  needs_result: "سجّل نتيجتها أولاً",
  typed_not_allowed: "تُمسح من ملصقها. لا تُكتب باليد",
  other_destination: "وجهتها فرع آخر",
  bag_closed: "الكيس مغلق",
  bag_open: "لم تنته تعبئة الكيس",
  bag_stuck: "في الكيس شحنة لا تذهب مع هذه الرحلة",
  not_in_bag: "ليست في هذا الكيس",
  in_bag: "داخل كيس. امسح الكيس نفسه",
  wrong_trip: "الرحلة لا تأخذ هذه الشحنة",
  trip_left: "انطلقت الرحلة",
  day_closed: "أقفل المندوب يومه",
  previous_day_open: "لم يُقفل يوم المندوب السابق",
  elsewhere: "ليست في هذا المخزن حسب السجل",
  before_its_date: "موعدها لم يأتِ بعد",
  other_store: "لمتجر آخر من متاجر هذا التاجر",
  in_handover: "في كشف آخر ينتظر تأكيد التاجر",
} as const;

/** سؤال لمن يمسح، وليس رفضاً */
export const isQuestion = (reason: string | null): boolean =>
  reason === "choose_parcel" || reason === "is_it_this" || reason === "other_trip";
/** رفض يُحسب على العمل. السؤال، وما مُسح مرتين، ليسا خطأ في الشحنة ولا في من مسحها */
export const isFailedScan = (reason: string | null): boolean =>
  reason !== null && reason !== "already_scanned" && !isQuestion(reason);

export const scanSessionBody = z.object({
  kind: z.enum(SCAN_KINDS),
  branchId: id,
  courierId: z.uuid().optional(),
  tripId: id.optional(),
  bagId: id.optional(),
  merchantId: id.optional(),
});
export const scanBody = z.object({
  /** يولده الجهاز لكل مسحة، فلا تُسجل مرتين إذا أُرسلت مرتين */
  requestId: z.uuid(),
  code: text(120),
  /** سبب كتابة الرقم باليد بدل مسحه */
  typedReason: optionalText(200).optional(),
  /** سُئل: هي في هذه الرحلة الأخرى، هل تستلمها؟ وقال نعم */
  otherTripId: id.optional(),
});

/** أين توضع الشحنة بعد المسح */
export const scanPlaceSchema = z.object({
  kind: z.enum(["shelf", "transfer", "return", "no_area"]),
  name: z.string(),
});

export const scanSchema = z.object({
  id: z.number().int(),
  code: z.string(),
  /** عدد شحنات الكيس إذا مُسح كيس كامل */
  count: z.number().int(),
  ok: z.boolean(),
  reason: z.string().nullable(),
  message: z.string(),
  place: scanPlaceSchema.nullable(),
  at: z.string(),
});
export type Scan = z.infer<typeof scanSchema>;

export const scanCountersSchema = z.object({
  /** المنتظر كله، والممسوح منه، وما لم يُمسح بعد، والمرفوض وهو أمامنا */
  expected: z.number().int(),
  scanned: z.number().int(),
  missing: z.number().int(),
  extra: z.number().int(),
});
export type ScanCounters = z.infer<typeof scanCountersSchema>;

export const scanSessionSchema = z.object({
  id,
  kind: z.enum(SCAN_KINDS),
  branchId: id,
  branchName: z.string(),
  /** اسم المندوب أو الرحلة أو الكيس أو التاجر */
  subject: z.string().nullable(),
  openedByName: z.string(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  counters: scanCountersSchema,
  scans: z.array(scanSchema),
});
export type ScanSession = z.infer<typeof scanSessionSchema>;
/** وصلت في رحلة أخرى إلى الفرع نفسه، ويُسأل عنها قبل استلامها */
export const otherTripSchema = z.object({
  id,
  fromBranchName: z.string(),
  driverName: z.string(),
});
export type OtherTrip = z.infer<typeof otherTripSchema>;

export const scanResultSchema = z.object({
  scan: scanSchema,
  counters: scanCountersSchema,
  /** يختار الموظف إحداها، وتُمسح برمزها */
  choices: z.array(parcelChoiceSchema).optional(),
  /** يُعاد مسحها ومعها otherTripId إذا قبل استلامها منها */
  otherTrip: otherTripSchema.optional(),
});
export type ScanResult = z.infer<typeof scanResultSchema>;

export const missingItemSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  merchantName: z.string(),
  codAmount: z.number().int(),
});
export type MissingItem = z.infer<typeof missingItemSchema>;

export const scanSessionListQuery = z.object({
  branchId: idText.optional(),
  kind: z.enum(SCAN_KINDS).optional(),
  open: z.stringbool().optional(),
  cursor: idText.optional(),
});
export const scanSessionRowSchema = scanSessionSchema.omit({ scans: true, counters: true }).extend({
  scanned: z.number().int(),
  refused: z.number().int(),
});
export type ScanSessionRow = z.infer<typeof scanSessionRowSchema>;
export const scanSessionListSchema = z.object({
  items: z.array(scanSessionRowSchema),
  nextCursor: z.number().int().nullable(),
});
export const closeSessionBody = z.object({
  /** الجرد: ما لم يُمسح يُبلّغ عن فقدانه */
  reportMissing: z.boolean(),
  note: optionalText(400),
});
