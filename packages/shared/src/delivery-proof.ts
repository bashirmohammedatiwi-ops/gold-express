/** إثبات التسليم: ما يُطلب من المندوب قبل أن تُسجل الشحنة مسلّمة، ومتى يكفي ما عنده */
import { isPrepaid } from "./cod.ts";
import { type Priced, shipmentValue } from "./custody.ts";
import type { WorkRules } from "./work-rules.ts";

export const PROOF_NEEDS = ["none", "code_or_photo", "code"] as const;
export type ProofNeed = (typeof PROOF_NEEDS)[number];

/** من أين جاء الرمز الذي كتبه المندوب */
export const CODE_WAYS = {
  customer: "رمز الزبون",
  /** أصدرته المتابعة بعد أن كلمت الزبون على رقمه المسجل */
  substitute: "رمز بديل من المتابعة",
  /** هاتف الزبون مغلق، فوافق صاحب حساب التاجر */
  owner: "رمز صاحب حساب التاجر",
} as const;
export type CodeWay = keyof typeof CODE_WAYS;
export const CODE_WAY_CODES = Object.keys(CODE_WAYS) as [CodeWay, ...CodeWay[]];

export const DELIVERY_CODE = {
  digits: 4,
  minutes: { customer: 15, substitute: 15, owner: 15 } satisfies Record<CodeWay, number>,
  /** تخمينات خاطئة لكل رمز */
  tries: 5,
  /**
   * لكل شحنة في اليوم: رسائلها تكلف مالاً، وكثرتها تخمين. ولكل نوع حده، فمن لم يصله رمزه
   * يبقى أمامه البديل ثم صاحب المتجر
   */
  perDay: { customer: 8, substitute: 5, owner: 3 } satisfies Record<CodeWay, number>,
} as const;

/** القيمة هي الأكبر من مبلغها وقيمتها المعلنة */
export function proofNeed(
  s: Priced & {
    codUsd: number;
    /** يُدفع لتاجرها عند التسليم، قبل أن يصل نقدها */
    isPaidEarly: boolean;
  },
  rules: Pick<WorkRules, "proofFrom" | "codeFrom">,
): ProofNeed {
  const value = shipmentValue(s);
  if (value > rules.codeFrom) return "code";
  return isPrepaid(s) || s.isPaidEarly || value > rules.proofFrom ? "code_or_photo" : "none";
}

/** الرمز البديل لا يكفي وحده: لم يصل الزبون شيء على هاتفه، فمعه صورة */
export function isProven(
  need: ProofNeed,
  { code, hasPhoto }: { code: CodeWay | null; hasPhoto: boolean },
): boolean {
  if (need === "none") return true;
  if (code !== null && (code !== "substitute" || hasPhoto)) return true;
  return need === "code_or_photo" && hasPhoto;
}
