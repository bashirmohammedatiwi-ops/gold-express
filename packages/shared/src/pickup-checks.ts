/** شحنة وقفت خارج عدد المندوب عند التاجر، وما الذي يدخلها فيه */
import { type Priced, shipmentValue } from "./custody.ts";
import type { WorkRules } from "./work-rules.ts";

export const PICKUP_CHECKS = {
  /** يصوّره المندوب، ويقرر التاجر: يعيد التغليف، أو يرسلها كما هي وتلفها بسببه عليه */
  packing: "تغليف ضعيف",
  /** صورة ما فيها وختم مرقم على كيسها، ويوافق مدير الفرع قبل أن نأخذها */
  value: "قيمة عالية",
} as const;
export type PickupCheckKind = keyof typeof PICKUP_CHECKS;
export const PICKUP_CHECK_KINDS = Object.keys(PICKUP_CHECKS) as [
  PickupCheckKind,
  ...PickupCheckKind[],
];

export const PICKUP_CHECK_ANSWERS = {
  agreed: "وافق",
  /** يعيد التاجر تغليفها. تبقى خارج العدد حتى يمسحها المندوب من جديد */
  repacks: "يعيد تغليفها",
  repacked: "أُعيد تغليفها",
  refused: "رفضها المدير",
  left: "بقيت عند التاجر",
  lowered: "خُفّضت قيمتها، فلم تحتج موافقة",
} as const;
export type PickupCheckAnswer = keyof typeof PICKUP_CHECK_ANSWERS;
export const PICKUP_CHECK_ANSWER_CODES = Object.keys(PICKUP_CHECK_ANSWERS) as [
  PickupCheckAnswer,
  ...PickupCheckAnswer[],
];

/** قيمتها إذا كانت لا تُستلم بلا موافقة المدير، أو null */
export function valueToApprove(
  s: Priced,
  { approveFrom }: Pick<WorkRules, "approveFrom">,
): number | null {
  const value = shipmentValue(s);
  return value > approveFrom ? value : null;
}
