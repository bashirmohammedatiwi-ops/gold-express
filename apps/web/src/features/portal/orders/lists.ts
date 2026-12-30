import { FAILURE_REASONS, type FailureReason, OWN_PLACES, type OwnPlace } from "@dahab/shared";

/** أقسام تجمع أكثر من مكان. returned ما رجع وما هو راجع، كما يعدّه التقرير */
export const ACROSS = {
  needs: { title: "تنتظر جوابك", empty: "لا طلب ينتظر جوابك.", asks: { view: "needs" } },
  running: { title: "لم تصل بعد", empty: "لا طلب في الطريق.", asks: { view: "running" } },
  created: { title: "كل ما أُضيف", empty: "لا طلب ضمن هذه الفترة.", asks: { mark: "created" } },
  returned: { title: "رجعت", empty: "لا طلب رجع.", asks: { mark: "returned" } },
} as const;
type Across = keyof typeof ACROSS;
export const isAcross = (text: string): text is Across => text in ACROSS;
export const isReason = (text: string): text is FailureReason => text in FAILURE_REASONS;
export const isPlace = (text: string): text is OwnPlace => text in OWN_PLACES;

const EMPTY: Record<OwnPlace, string> = {
  yours: "لا شيء عندك الآن. كل طلباتك خرجت.",
  company: "لا طلب لك عندنا الآن.",
  courier: "لا طلب لك مع المندوبين الآن.",
  arrived: "لم يصل طلب بعد.",
  back: "لا شيء راجع إليك.",
  ended: "لا طلب انتهى بلا توصيل.",
};

export function emptyText({
  isSearching,
  view,
  place,
  isNarrow,
}: {
  isSearching: boolean;
  view: Across | undefined;
  place: OwnPlace;
  isNarrow: boolean;
}): string {
  if (isSearching) return "لا طلب بهذا الاسم أو الرقم.";
  if (isNarrow) return "لا طلب بهذه الشروط.";
  return view ? ACROSS[view].empty : EMPTY[place];
}
