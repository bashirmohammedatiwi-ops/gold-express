/** بضاعة صارت للشركة: أين هي، وماذا تقرر فيها، وما يحق لمن يفتحها أن يفعله */
import { z } from "zod";
import {
  GOODS_ACTION_CODES,
  GOODS_DECISION_STATUS_CODES,
  GOODS_KIND_CODES,
  GOODS_QUOTES,
  GOODS_STATUS_CODES,
} from "../company-goods.ts";
import { PHOTO_LIMITS } from "../photos.ts";
import { amount, id, idText, instant, phoneSchema, text } from "./fields.ts";
import { photoSchema } from "./photos.ts";

/** ما يُفعل بها. الصور والاقتراح لهما مساراهما */
export const GOODS_STEPS = {
  receive: "استلمها المخزن",
  propose: "اقترح بيعها أو إتلافها",
  approve: "وافق",
  refuse: "ارفض",
  cancel: "ألغِ القرار",
  sell: "سجّل بيعها",
  destroy: "سجّل إتلافها",
  witness: "وقّع محضر الإتلاف",
  give_back: "أعدها إلى تاجرها",
  hand_over: "سلّمها لشركة التوصيل",
  charge_carrier: "احسبها على شركة التوصيل",
  write_off: "أنهِها، لن تصل",
} as const;
export type GoodsStep = keyof typeof GOODS_STEPS;
export const GOODS_STEP_CODES = Object.keys(GOODS_STEPS) as [GoodsStep, ...GoodsStep[]];

/** كيف أعاد التاجر ما دفعناه */
export const GOODS_REPAY_WAYS = {
  balance: "من رصيده القابل للسحب",
  cash: "نقداً إلى صندوقي",
} as const;
export type GoodsRepayWay = keyof typeof GOODS_REPAY_WAYS;
const REPAY_WAY_CODES = Object.keys(GOODS_REPAY_WAYS) as [GoodsRepayWay, ...GoodsRepayWay[]];

const why = text(1000, 3);
const quote = amount.min(250, "أقل سعر 250 د.ع");
export const goodsProposalBody = z
  .object({
    action: z.enum(GOODS_ACTION_CODES, "اختر بيعها أو إتلافها"),
    note: why,
    isIntact: z.boolean(),
    isPerishable: z.boolean(),
    /** أسعار ثلاثة من السوق، مع البيع وحده */
    quotes: z.array(quote).max(GOODS_QUOTES).default([]),
    price: quote.nullable().default(null),
  })
  .superRefine(({ action, quotes, price }, ctx) => {
    if (action === "destroy") return;
    if (quotes.length < GOODS_QUOTES) {
      ctx.addIssue({ code: "custom", path: ["quotes"], message: "اكتب ثلاثة أسعار من السوق" });
    }
    if (price === null) {
      ctx.addIssue({ code: "custom", path: ["price"], message: "اكتب السعر الذي تُباع به" });
    }
  });

const bare = <Step extends GoodsStep>(step: Step) => z.object({ step: z.literal(step), note: why });
export const goodsStepBody = z.discriminatedUnion("step", [
  bare("receive"),
  bare("approve"),
  bare("refuse"),
  bare("cancel"),
  z.object({
    step: z.literal("sell"),
    buyerName: text(120, 3),
    buyerPhone: phoneSchema,
    amount: amount.min(250, "أقل مبلغ 250 د.ع"),
  }),
  bare("destroy"),
  bare("witness"),
  z.object({
    step: z.literal("give_back"),
    way: z.enum(REPAY_WAY_CODES, "اختر كيف أعاد المبلغ"),
    /** من استلم القطع. الشحنة الكاملة تعود إليه كأي راجع، ويُكتب مستلمها حينها */
    receiverName: text(120, 3).nullable().default(null),
    note: why,
  }),
  z.object({ step: z.literal("hand_over"), receiverName: text(120, 3) }),
  bare("charge_carrier"),
  bare("write_off"),
]);
export type GoodsStepBody = z.infer<typeof goodsStepBody>;

export const goodsPhotoQuery = z.object({
  /** محضر الإتلاف، أو البضاعة نفسها */
  record: z.enum(["true", "false"]).default("false"),
});
export const MOST_GOODS_PHOTOS = PHOTO_LIMITS.perMessage;

export const goodsDecisionSchema = z.object({
  id,
  action: z.enum(GOODS_ACTION_CODES),
  status: z.enum(GOODS_DECISION_STATUS_CODES),
  note: z.string(),
  isIntact: z.boolean(),
  isPerishable: z.boolean(),
  quotes: z.array(z.number().int()),
  price: z.number().int().nullable(),
  neededPeople: z.number().int(),
  proposedByName: z.string(),
  proposedAt: instant,
  approvedBy: z.array(z.string()),
  buyerName: z.string().nullable(),
  buyerPhone: z.string().nullable(),
  soldFor: z.number().int().nullable(),
  /** من استلم ثمنها أو أتلفها */
  doneByName: z.string().nullable(),
  doneAt: instant.nullable(),
  witnessedByName: z.string().nullable(),
  recordPhotos: z.array(photoSchema),
});
export type GoodsDecision = z.infer<typeof goodsDecisionSchema>;

export const companyGoodsSchema = z.object({
  id,
  number: z.string(),
  kind: z.enum(GOODS_KIND_CODES),
  status: z.enum(GOODS_STATUS_CODES),
  merchantId: id,
  merchantName: z.string(),
  /** من حمل مصروفها */
  branchName: z.string(),
  /** في أي مخزن الآن، وبعهدة من */
  storeName: z.string().nullable(),
  keeperName: z.string().nullable(),
  carrierName: z.string().nullable(),
  /** ما دفعناه عنها، وما تحمله غيرنا منه */
  cost: z.number().int(),
  employeeBears: z.number().int(),
  carrierBears: z.number().int(),
  caseId: id,
  /** قضية تأخر وصولها */
  lateCaseId: id.nullable(),
  addedAt: instant,
  arriveBy: instant.nullable(),
  storedAt: instant.nullable(),
  /** من هذا اليوم يمكن بيعها، إلا إذا كانت تفسد */
  freeAt: instant.nullable(),
  /** لماذا لا تُباع ولا تُتلف الآن. null إذا لا مانع */
  waitsFor: z.string().nullable(),
  decision: goodsDecisionSchema.nullable(),
  /** ما يحق لمن فتحها الآن */
  steps: z.array(z.enum(GOODS_STEP_CODES)),
});
export type CompanyGoods = z.infer<typeof companyGoodsSchema>;

export const companyGoodsFileSchema = companyGoodsSchema.extend({
  description: z.string().nullable(),
  photos: z.array(photoSchema),
  history: z.array(
    z.object({
      id,
      step: z.enum(GOODS_STEP_CODES),
      byName: z.string().nullable(),
      note: z.string().nullable(),
      at: instant,
    }),
  ),
});
export type CompanyGoodsFile = z.infer<typeof companyGoodsFileSchema>;

/** deciding تنتظر موافقة، وdoing تنتظر من ينفذ */
export const GOODS_VIEWS = ["stored", "deciding", "doing", "awaited", "done"] as const;
export type GoodsView = (typeof GOODS_VIEWS)[number];
export const GOODS_VIEW_LABELS: Record<GoodsView, string> = {
  stored: "بلا قرار",
  deciding: "تنتظر الموافقة",
  doing: "تنتظر التنفيذ",
  awaited: "لم تصل المخزن",
  done: "انتهت",
};
export const companyGoodsQuery = z.object({
  view: z.enum(GOODS_VIEWS),
  branchId: idText.optional(),
  /** ما طال بقاؤه بلا قرار وحده */
  late: z.literal("true").optional(),
  cursor: idText.optional(),
});
export const companyGoodsListSchema = z.object({
  items: z.array(companyGoodsSchema),
  nextCursor: z.number().int().nullable(),
});
export type CompanyGoodsList = z.infer<typeof companyGoodsListSchema>;
