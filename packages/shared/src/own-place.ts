/** أين الطلب الآن بكلمة يفهمها التاجر، وما يفعله هو به بعدها */
import type { OwnNeed } from "./merchant-shipment.ts";
import { type MemberPower, type Membership, memberCan, seesPart } from "./merchant-team.ts";
import { type Direction, FINAL_STATUSES, type Status } from "./shipment.ts";

/** الأربعة الأولى طريقه إلى الزبون. والأخيران خارج الطريق، فلا يُعدّ راجع مع ما وصل */
export const OWN_PLACES = {
  yours: "عندك",
  company: "عند الشركة",
  courier: "مع المندوب",
  arrived: "وصل",
  back: "راجع إليك",
  ended: "انتهى بلا توصيل",
} as const;
export type OwnPlace = keyof typeof OWN_PLACES;
export const OWN_PLACE_CODES = Object.keys(OWN_PLACES) as [OwnPlace, ...OwnPlace[]];

const PLACE_OF: Record<Status, OwnPlace> = {
  new: "yours",
  picked_up: "company",
  at_warehouse: "company",
  in_transit: "company",
  out_for_delivery: "courier",
  delivered: "arrived",
  partially_delivered: "arrived",
  returned: "ended",
  lost: "ended",
  cancelled: "ended",
};

interface Whereabouts {
  status: Status;
  direction: Direction;
  returnDecided: boolean;
}
/** الراجع راجع أينما كان حتى يستلمه، لأن التاجر ينتظره هو لا مكانه */
export function ownPlace({ status, direction, returnDecided }: Whereabouts): OwnPlace {
  const isBack = direction === "return" || returnDecided;
  return isBack && !FINAL_STATUSES.includes(status) ? "back" : PLACE_OF[status];
}

/** ما يفعله التاجر الآن، ومن من فريقه يستطيعه */
const STEPS = {
  fix_phone: { text: "صحّح رقم الزبون", powers: ["changes.request"] },
  fix_address: { text: "أكمل العنوان", powers: ["changes.request"] },
  answer: { text: "أجبنا عن سؤالنا", powers: ["changes.request"] },
  answer_amount: { text: "وافق على المبلغ أو ارفضه", powers: ["amount.approve"] },
  raise_amount: { text: "المبلغ أقل من الأجرة، راجعه", powers: ["shipments.create"] },
  confirm_count: { text: "أكّد العدد مع المندوب", powers: ["shipments.handover"] },
  release: { text: "أعده للمندوب", powers: ["shipments.create", "shipments.handover"] },
  print: { text: "اطبع الملصق", powers: ["shipments.create", "shipments.handover"] },
  ask_courier: { text: "اطلب المندوب", powers: ["shipments.handover"] },
  confirm_return: { text: "أكّد أنه رجع إليك", powers: ["shipments.handover"] },
  collect: { text: "جاهز في فرعنا، استلمه", powers: ["shipments.handover"] },
} as const satisfies Record<string, { text: string; powers: readonly MemberPower[] }>;
export type OwnStep = keyof typeof STEPS;
export const OWN_STEP_CODES = Object.keys(STEPS) as [OwnStep, ...OwnStep[]];

const STEP_FOR: Record<OwnNeed, OwnStep> = {
  phone: "fix_phone",
  address: "fix_address",
  answer: "answer",
  amount: "answer_amount",
  below_fee: "raise_amount",
};

export interface OwnFactsNow extends Whereabouts {
  need: OwnNeed | null;
  /** أبقاه التاجر عنده، فلا يأخذه المندوب */
  isHeldBack: boolean;
  isPrinted: boolean;
  /** له طلب مندوب مفتوح في مكانه */
  isPickupAsked: boolean;
  /** في كشف أُرسل إلى التاجر وينتظر تأكيده */
  waitsForConfirm: boolean;
  /** المندوب يعدّه الآن أمامه، أو يحمله إليه */
  isInCount: boolean;
  /** على رف الفرع الذي يستلم منه رواجعه */
  isReadyToCollect: boolean;
}
/** null: لا شيء عليه الآن، أو ليس له أن يفعله */
export function ownNext(
  facts: OwnFactsNow,
  member: Pick<Membership, "job" | "powers" | "onlyOwn" | "governorates"> & { isHeld?: boolean },
): { step: OwnStep; text: string } | null {
  const step = stepFor(facts);
  if (!step) return null;
  const { text, powers } = STEPS[step];
  const isWhole = powers.every((power) => power === "shipments.handover");
  // العدد فيه شحنات لا يراها، فلا يؤكده ولا يطلب له مندوباً
  if (isWhole && seesPart(member)) return null;
  return powers.some((power) => memberCan(member, power)) ? { step, text } : null;
}
function stepFor(s: OwnFactsNow): OwnStep | null {
  if (s.need) return STEP_FOR[s.need];
  const place = ownPlace(s);
  if (place === "yours") {
    if (s.waitsForConfirm) return "confirm_count";
    if (s.isInCount) return null;
    if (s.isHeldBack) return "release";
    if (!s.isPrinted) return "print";
    return s.isPickupAsked ? null : "ask_courier";
  }
  if (place !== "back") return null;
  if (s.waitsForConfirm) return "confirm_return";
  return s.isReadyToCollect && !s.isInCount ? "collect" : null;
}
