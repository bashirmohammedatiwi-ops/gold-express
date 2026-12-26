/** حال خدمة الربط كما تُعرض للجميع: يعرف المبرمج منها هل العطل عندنا أو عنده */
import { z } from "zod";

/** من الأخف إلى الأشد */
export const LINK_STATES = ["ok", "slow", "late", "errors", "down"] as const;
export type LinkState = (typeof LINK_STATES)[number];
export const LINK_STATE_LABELS: Record<LinkState, { ar: string; en: string }> = {
  ok: { ar: "تعمل", en: "Working" },
  slow: { ar: "بطيئة", en: "Slow" },
  late: { ar: "الإشعارات متأخرة", en: "Webhooks are late" },
  errors: { ar: "بعض الطلبات لا تنجح", en: "Some requests fail" },
  down: { ar: "متوقفة", en: "Down" },
};

/** فشل قبل أن نعرف لمن الطلب، فقد يصيب الجميع */
export const EVERYONE = 0;
/** حساب واحد تتعثر طلباته ليس عطلاً في الخدمة، وقد يكون السبب ما يرسله */
const isShared = (accounts: readonly number[]): boolean =>
  accounts.includes(EVERYONE) || accounts.length > 1;

/** ما جرى في دقيقة أو أكثر على كل السيرفرات */
export interface LinkCounts {
  requests: number;
  /** لم ننجح في الجواب. خطأ الطلب نفسه ليس منها */
  failed: number;
  /** حسابات مختلفة أصابها. اثنان يكفيان، فلا نعدّ أكثر */
  failedFor: readonly number[];
  slow: number;
  slowFor: readonly number[];
  isLate: boolean;
}

/** طلب فاشل واحد في ليلة هادئة ليس عطلاً */
const FEWEST = 3;
/** حصتها من الطلبات */
const SOME_FAIL = 0.05;
const MOST_FAIL = 0.5;
const SOME_SLOW = 0.25;
/** جواب بعدها بطيء. دفعة من مئة شحنة تصل قبلها */
export const SLOW_AFTER_MS = 3000;

export function linkStateOf(counts: LinkCounts): LinkState {
  const { requests, failed, slow, isLate } = counts;
  const isMuch = (count: number, share: number) => count >= FEWEST && count >= requests * share;
  if (isShared(counts.failedFor)) {
    if (isMuch(failed, MOST_FAIL)) return "down";
    if (isMuch(failed, SOME_FAIL)) return "errors";
  }
  if (isLate) return "late";
  return isShared(counts.slowFor) && isMuch(slow, SOME_SLOW) ? "slow" : "ok";
}

export const STATUS_DAYS = 30;
const state = z.enum(LINK_STATES);
const moment = z.iso.datetime();
export const apiStatusSchema = z.object({
  state,
  state_text: z.string(),
  checked_at: moment,
  /** أقدمها أولاً. up حصة الدقائق التي عملنا فيها من 100 */
  days: z.array(z.object({ date: z.iso.date(), state, up: z.number().min(0).max(100) })),
  /** أحدثها أولاً. until فارغ لما لم ينته */
  incidents: z.array(z.object({ state, since: moment, until: moment.nullable() })),
});
export type ApiStatus = z.infer<typeof apiStatusSchema>;
