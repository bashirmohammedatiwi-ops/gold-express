import {
  ASK_MERCHANT_AFTER,
  CALL_RESULTS,
  CALLS,
  FAILURE_REASONS,
  type FollowUp,
  type FollowUpTask,
} from "@dahab/shared";
import { formatMoment, formatNumber } from "@/lib/format";

type Visited = Pick<
  FollowUp,
  "kind" | "note" | "courierName" | "failedAt" | "failureReason" | "attempts" | "status"
>;

/** ما حدث للشحنة، بجملة أو جملتين */
export function whatHappened(task: Visited): string {
  const courier = task.courierName ?? "المندوب";
  if (task.kind === "courier_waiting") {
    return `${courier} واقف عند الزبون الآن، وكتب: ${task.note}`;
  }
  if (task.kind === "carrier_partial") {
    return `سلّمت شركة التوصيل قسماً منها${task.note ? `، و${task.note}` : ""}. إذا وافق التاجر، اطلب موافقته على المبلغ وما يرجع، ثم سجّل «سُلّم قسم منها» في ملف الشركة.`;
  }
  if (task.failedAt && task.failureReason) {
    const reason = FAILURE_REASONS[task.failureReason];
    return `زارها ${courier} ${formatMoment(task.failedAt)}، وكتب: ${reason}. زياراتها ${formatNumber(task.attempts)}.`;
  }
  if (task.kind === "kept_long") return `باقية مع ${courier} منذ أيام ولم تُسلَّم.`;
  return task.status === "at_warehouse"
    ? "وصلت المخزن وقيمتها عالية. نتأكد من الزبون قبل خروجها."
    : `مع ${courier}، ولم تُسجل نتيجتها بعد.`;
}

/** لماذا نتصل بهذا الطرف الآن */
export function whyCall({ party, calls, unanswered, kind }: FollowUpTask): string | null {
  const last = calls.at(-1);
  if (last?.isMerchants) return `وصل من نظام التاجر: ${CALL_RESULTS[last.result].label}.`;
  if (party === "customer") {
    return last?.result === "new_phone" ? "أعطانا التاجر رقماً آخر للزبون." : null;
  }
  if (last?.party === "customer" && last.result !== "no_answer" && last.result !== "phone_off") {
    return `قال الزبون: ${CALL_RESULTS[last.result].label}. القرار للتاجر.`;
  }
  if (kind === "confirm_return" || unanswered >= CALLS) return "الزبون لا يرد. القرار للتاجر.";
  return unanswered >= ASK_MERCHANT_AFTER
    ? "الزبون لم يرد مرتين. اطلب من التاجر رقماً آخر له."
    : null;
}
