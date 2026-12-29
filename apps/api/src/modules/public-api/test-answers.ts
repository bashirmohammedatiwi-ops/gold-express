/** جواب المبرمج عن شحنته التجريبية: القواعد قواعد الحقيقية، والحال من الشحنة نفسها */
import {
  type ApiAnswered,
  type ApiAnswerInput,
  type ApiAnswerWays,
  addDays,
  type ChangeFacts,
  INITIAL_WORK_RULES,
  isoDayOf,
  ownState,
  type ShipmentEventType,
} from "@dahab/shared";
import { changeIn, waysIn } from "./answers.ts";
import { ApiProblem } from "./api-problem.ts";
import type { TestRow } from "./test-shipments.ts";

type Saved = TestRow["shipment"];

function situationIn(shipment: Saved): { facts: ChangeFacts; dateFrom: string } {
  if (shipment.status === "new") throw new ApiProblem(409, "still_yours");
  const today = isoDayOf(new Date());
  const { status, is_returning, cod_amount, declared_value } = shipment;
  return {
    dateFrom: shipment.failure_reason ? addDays(today, 1) : today,
    facts: {
      ...{ isOwnerConfirmed: false, hasOpenCase: false, isElsewhere: false },
      ...{ isCustomersDate: false, visitsOver: false, changesToday: 0 },
      ...{ status, direction: is_returning ? "return" : "forward", returnDecided: is_returning },
      ...{ wentOut: true, codAmount: cod_amount, value: Math.max(cod_amount, declared_value ?? 0) },
      dateUntil: addDays(today, INITIAL_WORK_RULES.postponeDays),
    },
  };
}

export const testWays = ({ number, shipment }: TestRow): ApiAnswerWays =>
  waysIn({ number, needs: shipment.needs }, situationIn(shipment));

export function answerTest(
  { number, shipment }: TestRow,
  answer: ApiAnswerInput,
): { result: ApiAnswered["result"]; shipment: Saved; event: ShipmentEventType | null } {
  const { facts, dateFrom } = situationIn(shipment);
  const ways = waysIn({ number, needs: null }, { facts, dateFrom });
  const wanted = changeIn(answer);
  const kept = { shipment, event: null };
  const wayFor = { date: ways.postpone, address: ways.new_address, phone2: ways.new_phone };
  if (!wanted) {
    if (ways.new_address.way === "no") throw new ApiProblem(409, "cannot_change_now");
    return { result: "done", ...kept };
  }
  const { way } = wanted.kind === "cancel" ? ways.return : wayFor[wanted.kind];
  if (way === "no") throw new ApiProblem(409, "cannot_change_now");
  if (way === "staff") return { result: "waiting", ...kept };
  switch (wanted.kind) {
    case "address":
      return { result: "done", ...changed(shipment, { address: wanted.value }) };
    case "phone2":
      return { result: "done", ...changed(shipment, { phone2: wanted.value }) };
    case "date": {
      const { value } = wanted;
      if (value < dateFrom || value > (facts.dateUntil ?? "")) {
        throw new ApiProblem(422, "date_not_open", "date");
      }
      return { result: "done", ...postponed(shipment, value) };
    }
    default:
      return { result: "waiting", ...kept };
  }
}

/** إعادة الجواب نفسه لا ترسل إشعاراً ثانياً */
const changed = (shipment: Saved, now: Partial<Pick<Saved, "address" | "phone2">>) => {
  const after = { ...shipment, ...now };
  const isSame = after.address === shipment.address && after.phone2 === shipment.phone2;
  return { shipment: after, event: isSame ? null : ("shipment.updated" as const) };
};
function postponed(shipment: Saved, date: string) {
  const { status, is_returning: returnDecided } = shipment;
  const { title } = ownState({
    ...{ status, need: null, isPostponed: true, returnDecided },
    ...{ direction: "forward", failureReason: shipment.failure_reason },
  });
  return {
    shipment: { ...shipment, postponed_to: date, status_text: title },
    event: shipment.postponed_to === date ? null : ("shipment.postponed" as const),
  };
}
