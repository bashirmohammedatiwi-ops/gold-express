/** يفحص ما كتبه المنفذ قبل تنفيذ العملية */
import {
  addDays,
  CASH_STEP,
  formatDate,
  formatNumber,
  mayPayFee,
  OPERATIONS,
  postponeUntil,
  visitsProven,
  type Workplace,
} from "@dahab/shared";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { OperationInput, Step } from "./operation-effects.ts";
import { hasResult, needsResult, type ShipmentRow } from "./shipment-row.ts";

/** ما كتبه المنفذ، وما سبق تسجيله للزيارة نفسها */
export function assertInput(
  row: ShipmentRow,
  {
    input,
    place,
    isPromised = false,
  }: Pick<Step, "input" | "place"> & Partial<Pick<Step, "isPromised">>,
): void {
  const { needs } = OPERATIONS[input.operation];
  if (needs === "note" && !input.note) throw invalidField("note", "اكتب السبب");
  if (needs === "reason" && !input.reason) throw invalidField("reason", "اختر سبب عدم التسليم");
  if ((needs === "date" || input.operation === "set_date") && place) {
    const first = addDays(place.today, needs === "date" ? 1 : 0);
    const last = postponeUntil(row, place);
    if (last === null) {
      throw new AppError(
        409,
        "postpone_used",
        `أُجّلت ${place.rules.postponeDays} أيام، وهو الحد. سجّل سبب عدم التسليم`,
      );
    }
    if (!input.postponedTo || input.postponedTo < first || input.postponedTo > last) {
      throw invalidField("postponedTo", `اختر موعداً قبل نهاية ${formatDate(last)}`);
    }
  }
  if (input.operation === "confirm_return" && place && !isReturnProven(row, input, place)) {
    throw new AppError(
      409,
      "needs_answer",
      `يُؤكد الراجع بجواب من الزبون أو التاجر، أو بعد ${place.rules.maxVisits} زيارات فاشلة`,
    );
  }
  if (isPromised && input.reason === "price_difference") {
    throw new AppError(
      409,
      "merchant_agreed",
      "وافق التاجر على ما طلبه الزبون. عد إليه، أو سجّل أنك لم تصل إليه فلا تُحسب زيارة",
    );
  }
  // ما رجع من شركة توصيل وصل إلى يدنا، ولو لم يصل خبره قبله
  if (input.operation === "back_to_warehouse" && row.carrierId === null && !hasResult(row)) {
    throw needsResult();
  }
  if (input.operation === "not_reached" && (row.attemptFailedAt || row.notReachedAt)) {
    throw new AppError(409, "already_recorded", "سُجلت لهذه الزيارة نتيجة");
  }
}

/** ما دُفع من أجرة التوصيل عند الرفض. ما زاد عنها ليس أجرة، ولو كتبه المندوب خطأ لصار بيعاً بلا تسليم */
export function feePaidWith(
  { fee }: ShipmentRow,
  { operation, reason, feePaid }: OperationInput,
): number | null {
  if (!feePaid) return null;
  if (operation !== "fail_attempt" || !mayPayFee(reason)) {
    throw invalidField("feePaid", "أجرة التوصيل تُقبض ممن رأى الشحنة ورفضها وحده");
  }
  if (!fee) throw invalidField("feePaid", "لا أجرة على هذه الشحنة");
  const paid = feePaid === true ? fee : feePaid;
  if (paid > fee) {
    throw invalidField("feePaid", `أجرة توصيلها ${formatNumber(fee)}، وما زاد عنها يعود للزبون`);
  }
  if (paid % CASH_STEP !== 0) throw invalidField("feePaid", "المبلغ من مضاعفات 250");
  return paid;
}

/** كلمة المندوب وحدها لا تكفي. وما أوقفه التاجر في زيارته قراره معه */
const isReturnProven = (row: ShipmentRow, input: OperationInput, { rules }: Workplace): boolean =>
  input.isAnswered === true ||
  row.failureReason === "stopped_by_merchant" ||
  visitsProven(row, rules);
