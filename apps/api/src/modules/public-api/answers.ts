/** ما يعنيه جواب نظام التاجر عندنا: أي تغيير يطلبه، وما يُكتب للمتابعة، وما يُقبل منه الآن */
import {
  type ApiAnswerInput,
  type ApiAnswerWay,
  type ApiAnswerWays,
  type ApiCallResult,
  type AskedKind,
  type CallResult,
  type ChangeFacts,
  changeWay,
} from "@dahab/shared";

/** أسماؤها ثابتة للمبرمج، ولو تغيرت أسماؤنا */
const CALLS = {
  no_answer: "no_answer",
  phone_off: "phone_off",
  new_date: "date_set",
  new_address: "address_given",
  new_phone: "wrong_number",
  refused: "refused_on_arrival",
  never_ordered: "never_ordered",
} as const satisfies Record<ApiCallResult, CallResult>;

/** ما يقوله للمتابعة. الاتصال بالزبون، وغيره كلام التاجر نفسه */
export const saidBy = (answer: ApiAnswerInput) => {
  if (answer.answer === "call") return { party: "customer", result: CALLS[answer.result] } as const;
  const result = answer.answer === "return" ? "merchant_return" : "merchant_date";
  return { party: "merchant", result } as const;
};

export type WantedChange =
  { kind: "date" | "address" | "phone2"; value: string } | { kind: "cancel"; value: null };
/** null لما يُسجل ولا يغير شيئاً */
export function changeIn(answer: ApiAnswerInput): WantedChange | null {
  if (answer.answer === "postpone") return { kind: "date", value: answer.date };
  if (answer.answer === "return") return { kind: "cancel", value: null };
  switch (answer.result) {
    case "new_date":
      return { kind: "date", value: answer.date };
    case "new_address":
      return { kind: "address", value: answer.address };
    // رقم ثانٍ لا بديل: المندوب يجرب الاثنين
    case "new_phone":
      return { kind: "phone2", value: answer.phone };
    case "refused":
    case "never_ordered":
      return { kind: "cancel", value: null };
    default:
      return null;
  }
}

/** المفتاح لا يصله رمز صاحب الحساب، فما يحتاجه يقرره موظف */
export function wayOf(kind: AskedKind, facts: ChangeFacts): ApiAnswerWay {
  const { way, why } = changeWay(kind, facts);
  return way === "owner_code" ? { way: "staff", why } : { way, why };
}
export function waysIn(
  { number, needs }: Pick<ApiAnswerWays, "number" | "needs">,
  { facts, dateFrom }: { facts: ChangeFacts; dateFrom: string },
): ApiAnswerWays {
  const postpone = wayOf("date", facts);
  const isOpen = postpone.way !== "no";
  return {
    ...{ number, needs },
    postpone: {
      ...postpone,
      from: isOpen ? dateFrom : null,
      until: isOpen ? facts.dateUntil : null,
    },
    return: wayOf("cancel", facts),
    new_address: wayOf("address", facts),
    new_phone: wayOf("phone2", facts),
  };
}
