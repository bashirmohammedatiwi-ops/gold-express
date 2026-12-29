import { expect, test } from "vitest";
import { FAILURE_REASONS, inOrderWords, ownState, type Status, workSentences } from "./index.ts";

const FACTS = {
  direction: "forward",
  returnDecided: false,
  failureReason: null,
  need: null,
  isPostponed: false,
} as const;
const STATUSES = [
  "new",
  "picked_up",
  "at_warehouse",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "partially_delivered",
  "returned",
  "lost",
  "cancelled",
] as const satisfies readonly Status[];

test("حال الطلب بصيغة المذكر، فلا يقرأ التاجر «سُلّمت» عن طلب", () => {
  const titles = [
    ...STATUSES.map((status) => ownState({ ...FACTS, status }).title),
    ownState({ ...FACTS, status: "at_warehouse", isPostponed: true }).title,
    ownState({ ...FACTS, status: "at_warehouse", returnDecided: true }).title,
  ].map(inOrderWords);
  // المؤنث الباقي لما هو مؤنث فعلاً
  expect(titles.filter((title) => /[ةت]$|ها\b/.test(title))).toEqual([]);
  expect(titles).toContain("سُلّم");
});

test("ما لا نعرفه تتبدل كلمته وحدها، وما ليس عن شحنة يبقى كما هو", () => {
  expect(inOrderWords("لا توجد شحنة بهذا الرقم")).toBe("لا يوجد طلب بهذا الرقم");
  expect(inOrderWords("هذه الشحنة لمتجر آخر")).toBe("هذا الطلب لمتجر آخر");
  expect(inOrderWords(FAILURE_REASONS.refused)).toBe(FAILURE_REASONS.refused);
  const { canText, cannotText } = workSentences({ job: "packing", powers: [] });
  expect(inOrderWords(`${canText} ${cannotText}`)).not.toContain("شحن");
});
