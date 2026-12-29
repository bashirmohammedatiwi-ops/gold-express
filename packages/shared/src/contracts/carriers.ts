/** شركات التوصيل كما تديرها الإدارة: الاتفاق، ومعاني الحالات، والحساب */
import { z } from "zod";
import {
  CARRIER_LINE_KIND_CODES,
  CARRIER_LINK_CODES,
  CARRIER_MEANING_CODES,
  CARRIER_PAY_WAY_CODES,
  CARRIER_SYSTEM_CODES,
  CARRIER_VERDICTS,
} from "../carriers.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { amount, governorate, id, idText, instant, optionalText, text } from "./fields.ts";
import { merchantCreateBody } from "./merchants.ts";

const count = z.number().int();
const sum = z.number().int();

/** حساب الشركة حساب تاجر، ففرعه يحاسبها عما ترسله إلينا */
export const carrierCreateBody = z.object({
  name: merchantCreateBody.shape.name,
  phone: merchantCreateBody.shape.phone,
  branchId: id,
  link: z.enum(CARRIER_LINK_CODES),
});
export const carrierUpdateBody = z
  .object({
    link: z.enum(CARRIER_LINK_CODES),
    system: z.enum(CARRIER_SYSTEM_CODES),
    baseUrl: text(300),
    /** يُحفظ مشفراً ولا يعود */
    secret: text(400, 8),
    debtCeiling: amount.min(1, "اكتب حداً أكبر من صفر"),
  })
  .partial();
export const carrierPriceSchema = z.object({
  governorate,
  centerFee: amount,
  edgeFee: amount,
  returnFee: amount,
  isRouted: z.boolean(),
});
export type CarrierPrice = z.infer<typeof carrierPriceSchema>;
export const carrierPricesBody = z.object({
  prices: z
    .array(carrierPriceSchema)
    .max(GOVERNORATE_CODES.length)
    .refine(
      (prices) => new Set(prices.map((p) => p.governorate)).size === prices.length,
      "محافظة مكررة",
    ),
});

export const CARRIER_STATES = {
  setup: "لم يكتمل إعدادها",
  working: "تعمل",
  full: "بلغت حدها",
  stopped: "متوقفة",
} as const;
export type CarrierState = keyof typeof CARRIER_STATES;

const money = z.object({
  /** ما قبضته لنا، وأجرتها منه */
  theirCash: sum,
  theirFee: sum,
  /** أجور رواجعها، وما ضاع عندها، وما صُحّح بعد تسويته */
  other: sum,
  theyOwe: sum,
  /** ما قبضناه لها ووصل نقده، وأجرتنا منه */
  ourCash: sum,
  ourFee: sum,
  /** ما خُصم من مستحقها في تسوية لم تخرج دفعتها بعد */
  carried: sum,
  weOwe: sum,
  /** موقوف حتى يُحسم مبلغه */
  disputed: sum,
});
export type CarrierMoney = z.infer<typeof money>;

export const carrierRowSchema = z.object({
  id,
  name: z.string(),
  link: z.enum(CARRIER_LINK_CODES),
  state: z.enum(["setup", "working", "full", "stopped"]),
  linkError: z.string().nullable(),
  held: count,
  silent: count,
  /** حالات بلا معنى، وكم شحنة تنتظرها */
  unknownCodes: count,
  unknownParcels: count,
  disputedLines: count,
  /** لمن يرى المال وحده */
  net: sum.nullable(),
  exposure: sum.nullable(),
  debtCeiling: sum.nullable(),
});
export type CarrierRow = z.infer<typeof carrierRowSchema>;
export const carrierListSchema = z.object({ items: z.array(carrierRowSchema) });

/** خلال 30 يوماً. null إذا لا يكفي ما انتهى للحساب */
const performance = z.object({
  finished: count,
  delivered: count,
  deliverHours: z.number().nullable(),
  payHours: z.number().nullable(),
});
export type CarrierPerformance = z.infer<typeof performance>;

export const carrierDifferenceSchema = z.object({
  number: z.string(),
  theirNumber: z.string().nullable(),
  /** ما نعرفه، وما قاله نظامها */
  ours: z.string(),
  theirs: z.string(),
});
const nightCheck = z.object({
  day: z.string(),
  /** لمن يرى الشركة كلها */
  matched: count.nullable(),
  /** ما يخص فروعه */
  differences: z.array(carrierDifferenceSchema),
});

export const carrierFileSchema = carrierRowSchema.extend({
  phone: z.string(),
  branchName: z.string(),
  system: z.enum(CARRIER_SYSTEM_CODES).nullable(),
  baseUrl: z.string().nullable(),
  hasSecret: z.boolean(),
  heardAt: instant.nullable(),
  startedAt: instant.nullable(),
  stoppedAt: instant.nullable(),
  needs: z.array(z.enum(["prices", "ceiling", "link", "statuses"])),
  prices: z.array(carrierPriceSchema),
  refusedUpdates: count,
  money: money.nullable(),
  /** مبالغ ما بعهدتها أو في طريقه إليها */
  onTheWay: sum.nullable(),
  performance,
  check: nightCheck.nullable(),
  /** مطابقة كشفها. لمن يرى حسابها */
  reconciling: z
    .object({
      /** آخر مطابقة، وكم بقي فيها */
      last: z.object({ id, from: z.string(), to: z.string(), waiting: count }).nullable(),
      /** فروق أجابت عنها الشركة ولم يقرأ أحد جوابها، في كل المطابقات */
      answered: count,
    })
    .nullable(),
  /** من يستطيع دخول بوابتها الآن */
  portalUsers: count,
  can: z.object({
    manage: z.boolean(),
    follow: z.boolean(),
    settle: z.boolean(),
    decide: z.boolean(),
    charge: z.boolean(),
    reconcile: z.boolean(),
  }),
});
export type CarrierFile = z.infer<typeof carrierFileSchema>;

const meaning = z.object({
  code: text(120),
  meaning: z.enum(CARRIER_MEANING_CODES),
  reason: z.enum(FAILURE_REASON_CODES).nullable(),
});
export const carrierStatusesBody = z.object({
  statuses: z
    .array(
      meaning.refine((s) => (s.meaning === "failed") === (s.reason !== null), {
        message: "اختر سبب التعذر",
        path: ["reason"],
      }),
    )
    .min(1)
    .max(100),
});
export const carrierStatusSchema = z.object({
  code: z.string(),
  meaning: z.enum(CARRIER_MEANING_CODES).nullable(),
  reason: z.enum(FAILURE_REASON_CODES).nullable(),
  /** كم شحنة تنتظر معناها */
  waiting: count,
  firstSeenAt: instant,
});
export const carrierRefusedSchema = z.object({
  id,
  number: z.string(),
  code: z.string(),
  saidAt: instant,
  problem: z.string(),
});
export const carrierStatusesSchema = z.object({
  statuses: z.array(carrierStatusSchema),
  /** آخر ما رُفض ولم يره أحد */
  refused: z.array(carrierRefusedSchema),
});
export type CarrierStatuses = z.infer<typeof carrierStatusesSchema>;

export const CARRIER_LINE_FILTERS = {
  open: "تنتظر التسوية",
  disputed: "مبلغها مختلف",
  settled: "سُوّيت",
} as const;
export type CarrierLineFilter = keyof typeof CARRIER_LINE_FILTERS;
export const carrierLinesQuery = z.object({
  filter: z.enum(["open", "disputed", "settled"]).default("open"),
  settlementId: idText.optional(),
  cursor: idText.optional(),
});
export const carrierLineSchema = z.object({
  id,
  at: instant,
  kind: z.enum(CARRIER_LINE_KIND_CODES),
  number: z.string(),
  cash: sum,
  fee: sum,
  amount: sum,
  saidCash: sum.nullable(),
  isDisputed: z.boolean(),
  settlementId: id.nullable(),
});
export type CarrierLine = z.infer<typeof carrierLineSchema>;
export const carrierLinesSchema = z.object({
  items: z.array(carrierLineSchema),
  nextCursor: z.number().int().nullable(),
});
export const carrierVerdictBody = z.object({
  verdict: z.enum(CARRIER_VERDICTS),
  note: text(400, 3),
});

export const carrierSettleBody = z
  .object({
    /** الصافي الذي رآه من يضغط. إذا تغير يُرفض ويراه من جديد */
    net: sum,
    way: z.enum(CARRIER_PAY_WAY_CODES).nullable(),
    reference: optionalText(120),
  })
  .refine(({ way, reference }) => way !== "transfer" || reference !== null, {
    message: "اكتب رقم الحوالة",
    path: ["reference"],
  });
export const carrierSettlementSchema = z.object({
  id,
  at: instant,
  theyOwe: sum,
  weOwe: sum,
  way: z.enum(CARRIER_PAY_WAY_CODES).nullable(),
  reference: z.string().nullable(),
  payoutId: id.nullable(),
  byName: z.string(),
});
export type CarrierSettlement = z.infer<typeof carrierSettlementSchema>;
export const carrierSettlementsSchema = z.object({ items: z.array(carrierSettlementSchema) });

/** ضاعت عندها، فتتحمل ما عُوّض به صاحبها أو غيره باتفاق */
export const carrierLossBody = z.object({
  number: text(40),
  amount: amount.min(1, "اكتب المبلغ"),
  note: text(400, 3),
});
