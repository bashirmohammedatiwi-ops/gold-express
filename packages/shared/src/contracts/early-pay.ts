/** «عند التسليم»: طلبه لتاجر، والموافقة عليه مع سقفه، وإيقافه والرجوع عنه */
import { z } from "zod";
import {
  EARLY_PAY_CONDITION_CODES,
  EARLY_PAY_PAUSE_CODES,
  EARLY_PAY_STATUSES,
  EARLY_PAY_VERDICTS,
} from "../early-pay.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

export const EARLY_PAY_ACTIONS = ["approve", "reject", "resume", "end"] as const;
export type EarlyPayAction = (typeof EARLY_PAY_ACTIONS)[number];

export const earlyPaySchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  branchName: z.string(),
  status: z.enum(EARLY_PAY_STATUSES),
  ceiling: z.number().int(),
  /** ما دفعناه أو حجزناه قبل وصول نقده، وما على التاجر */
  used: z.number().int(),
  requestedByName: z.string(),
  requestedAt: z.string(),
  requestNote: z.string().nullable(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
  pausedAt: z.string().nullable(),
  pauseReason: z.enum(EARLY_PAY_PAUSE_CODES).nullable(),
  /** آخر لحظة يُدفع فيها عند التسليم، بعد إشعار التاجر */
  endsAt: z.string().nullable(),
  endNote: z.string().nullable(),
  actions: z.array(z.enum(EARLY_PAY_ACTIONS)),
});
export type EarlyPay = z.infer<typeof earlyPaySchema>;

/** صفحة التاجر: ما يعمل الآن، والطلب المفتوح، واقتراح النظام */
export const merchantEarlyPaySchema = z.object({
  current: earlyPaySchema.nullable(),
  request: earlyPaySchema.nullable(),
  suggestion: z.object({
    verdict: z.enum(EARLY_PAY_VERDICTS),
    conditions: z.array(
      z.object({
        code: z.enum(EARLY_PAY_CONDITION_CODES),
        value: z.number(),
        limit: z.number(),
        isMet: z.boolean(),
      }),
    ),
    ceiling: z.number().int(),
  }),
  /** مغلق حتى تحدد الإدارة سقف الشركة */
  isOpen: z.boolean(),
  canRequest: z.boolean(),
});
export type MerchantEarlyPay = z.infer<typeof merchantEarlyPaySchema>;

const ceiling = amount.positive("اكتب السقف");
export const earlyPayRequestBody = z.object({ ceiling, note: optionalText(400) });
/** مخالفة الاقتراح تحتاج سبباً مكتوباً، والخدمة تفحص ذلك */
export const earlyPayApproveBody = z.object({ ceiling, note: optionalText(400) });
export const earlyPayNoteBody = z.object({ note: text(400, 3) });

export const EARLY_PAY_VIEWS = ["requested", "paused", "active"] as const;
export type EarlyPayView = (typeof EARLY_PAY_VIEWS)[number];
export const EARLY_PAY_VIEW_LABELS: Record<EarlyPayView, string> = {
  requested: "تنتظر الموافقة",
  paused: "أوقفها النظام",
  active: "تعمل",
};
export const earlyPayListQuery = z.object({
  view: z.enum(EARLY_PAY_VIEWS),
  cursor: idText.optional(),
});
export const earlyPayListSchema = z.object({
  items: z.array(earlyPaySchema),
  nextCursor: z.number().int().nullable(),
});

/** سقف الشركة كلها. يُفحص عند منح سقف أو رفعه فقط */
export const earlyPayLimitSchema = z.object({
  limit: z.number().int().nullable(),
  granted: z.number().int(),
  setByName: z.string().nullable(),
  setAt: z.string().nullable(),
});
export type EarlyPayLimit = z.infer<typeof earlyPayLimitSchema>;
const MOST_FOR_COMPANY = 100_000_000_000;
export const earlyPayLimitBody = z.object({
  limit: z.number("اكتب المبلغ").int().min(0).max(MOST_FOR_COMPANY, "المبلغ كبير جداً"),
});
