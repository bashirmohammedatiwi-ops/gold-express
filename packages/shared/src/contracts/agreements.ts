/** الأسعار المتفق عليها مع تاجر، أو مع متجر واحد من متاجره */
import { z } from "zod";
import { amount, governorate, id, idText, instant, text } from "./fields.ts";

/** سطر واحد: من فرع أو من كل الفروع، إلى منطقة أو محافظة أو كل الوجهات. الأدق يفوز */
const rate = z.object({
  /** null من كل الفروع */
  originBranchId: id.nullable(),
  areaId: id.nullable(),
  governorate: governorate.nullable(),
  /** مركز المحافظة أو أطرافها، وnull يشمل الاثنين */
  isCenter: z.boolean().nullable(),
  fee: amount.min(1, "الأجرة أكبر من صفر"),
});
const agreementRateBody = rate
  .refine((row) => row.areaId === null || row.governorate === null, {
    path: ["areaId"],
    message: "اختر منطقة أو محافظة، وليس الاثنين",
  })
  .refine((row) => row.isCenter === null || row.governorate !== null, {
    path: ["governorate"],
    message: "اختر المحافظة",
  });

/** الاتفاق لا يُعدَّل بعد إعداده. التعديل نسخة جديدة تنهي السابقة عند سريانها */
export const agreementBody = z.object({
  merchantId: id,
  /** null يشمل كل متاجر التاجر */
  storeId: id.nullable(),
  /** null يبدأ مع الموافقة */
  startsAt: instant.nullable(),
  /** null بلا نهاية */
  endsAt: instant.nullable(),
  /** null تبقى أجرة الراجع على القاعدة العامة */
  returnFee: amount.nullable(),
  /** على أي أساس تفاوضنا */
  reason: text(400, 3),
  rates: z.array(agreementRateBody).min(1, "أضف سعراً واحداً على الأقل").max(200),
});
export type AgreementInput = z.input<typeof agreementBody>;

/** تنهي الشركة الاتفاق الذي بلا نهاية وحده، بإشعار لا يقل عن PRICE_NOTICE_DAYS */
export const agreementEndBody = z.object({ endsAt: instant, reason: text(400, 3) });

export const AGREEMENT_STATUSES = ["pending", "awaiting_merchant", "agreed", "rejected"] as const;

/** ما يظهر للمستخدم: الحالة مع موقعها من اليوم */
export const AGREEMENT_STATE_LABELS = {
  pending: "تنتظر الموافقة",
  awaiting_merchant: "تنتظر قبول التاجر",
  upcoming: "تبدأ لاحقاً",
  active: "سارية",
  ended: "انتهت",
  rejected: "مرفوضة",
} as const;
export type AgreementState = keyof typeof AGREEMENT_STATE_LABELS;
const AGREEMENT_STATES = Object.keys(AGREEMENT_STATE_LABELS) as [
  AgreementState,
  ...AgreementState[],
];

/** أثر الاتفاق إذا سرى: على مناطقه، وعلى شحنات آخر 30 يوماً */
export const agreementImpactSchema = z.object({
  coveredAreas: z.number().int(),
  /** مناطق ترتفع أجرتها عما يدفعه التاجر الآن */
  raisedAreas: z.number().int(),
  raisesReturnFee: z.boolean(),
  /** فيه سعر أقل من المسموح، أو وجهة لم يُحدد لها حد. توافق عليه الإدارة العامة وحدها */
  needsCompany: z.boolean(),
  shipments: z.number().int(),
  /** بأسعاره الحالية، ثم بالاتفاق، ثم بالسعر العام */
  before: z.number().int(),
  after: z.number().int(),
  general: z.number().int(),
  /** لو رُفع ما نزل عن أقل سعر إليه. null إذا لم ينزل شيء، أو كانت وجهة منه بلا حد */
  atFloor: z.number().int().nullable(),
});
export type AgreementImpact = z.infer<typeof agreementImpactSchema>;

export const agreementSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  branchName: z.string(),
  state: z.enum(AGREEMENT_STATES),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  returnFee: z.number().int().nullable(),
  reason: z.string(),
  rates: z.array(
    // سطر المنطقة يُعرض مع محافظتها، لأن أسماء المناطق تتكرر
    rate.extend({ areaName: z.string().nullable(), originBranchName: z.string().nullable() }),
  ),
  preparedByName: z.string(),
  preparedAt: z.string(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
});
export type Agreement = z.infer<typeof agreementSchema>;

export const agreementFileSchema = agreementSchema.extend({
  /** محسوب الآن ما دام ينتظر الموافقة، ومحفوظ كما كان يومها بعدها */
  impact: agreementImpactSchema,
  /** ما يستطيع المستخدم الحالي فعله الآن */
  can: z.object({ approve: z.boolean(), reject: z.boolean(), end: z.boolean() }),
});
export type AgreementFile = z.infer<typeof agreementFileSchema>;

export const agreementListQuery = z.object({
  merchantId: idText.optional(),
  show: z.enum(["all", "pending", "ending", "below_floor"]).default("all"),
  cursor: idText.optional(),
});
export const agreementListSchema = z.object({
  items: z.array(agreementSchema),
  nextCursor: z.number().int().nullable(),
});
export type AgreementList = z.infer<typeof agreementListSchema>;
/** ما يحتاج متابعة ضمن نطاق المستخدم */
export const agreementCountsSchema = z.object({
  pending: z.number().int(),
  ending: z.number().int(),
  /** سارية ونزلت عن أقل سعر بعد أن رفعته الإدارة */
  belowFloor: z.number().int(),
  /** تجار طُلب ربطهم بقائمة أسعار */
  pendingLists: z.number().int(),
});
export type AgreementCounts = z.infer<typeof agreementCountsSchema>;
