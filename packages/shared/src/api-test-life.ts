/** حياة الشحنة التجريبية: خطوات يحركها المبرمج بنفسه، ليرى ما يصله عند كل منها */
import { ownState } from "./merchant-shipment.ts";
import type { FailureReason, Status } from "./shipment.ts";

interface TestStep {
  from: readonly Status[];
  to: Status;
  /** تبدأ بها رحلة الرجوع، أو لا تكون إلا فيها */
  isReturning?: true;
}
export const TEST_STEPS = {
  picked_up: { from: ["new"], to: "picked_up" },
  arrived: { from: ["picked_up"], to: "at_warehouse" },
  out_for_delivery: { from: ["at_warehouse"], to: "out_for_delivery" },
  delivered: { from: ["out_for_delivery"], to: "delivered" },
  /** تعثر، وتبقى مع المندوب ليحاول ثانية */
  failed: { from: ["out_for_delivery"], to: "out_for_delivery" },
  returning: { from: ["at_warehouse", "out_for_delivery"], to: "at_warehouse", isReturning: true },
  returned: { from: ["at_warehouse"], to: "returned", isReturning: true },
} as const satisfies Record<string, TestStep>;
export type TestStepName = keyof typeof TEST_STEPS;
export const TEST_STEP_NAMES = Object.keys(TEST_STEPS) as [TestStepName, ...TestStepName[]];
/** ما تمر به من يضغط «جرّب الآن» */
export const TEST_WAY = [
  "picked_up",
  "arrived",
  "out_for_delivery",
  "delivered",
] as const satisfies readonly TestStepName[];

export interface TestState {
  status: Status;
  is_returning: boolean;
  failure_reason: FailureReason | null;
}
/** null إذا لم يكن هذا دورها الآن */
export function testStateAfter(now: TestState, name: TestStepName): TestState | null {
  const step: TestStep = TEST_STEPS[name];
  const isTurn = step.from.includes(now.status) && (name === "returned") === now.is_returning;
  if (!isTurn) return null;
  return {
    status: step.to,
    is_returning: step.isReturning ?? false,
    failure_reason: name === "failed" ? "no_answer" : null,
  };
}

export const testStateText = ({ status, is_returning, failure_reason }: TestState): string =>
  ownState({
    ...{ status, need: null, isPostponed: false, returnDecided: is_returning },
    direction: is_returning ? "return" : "forward",
    failureReason: failure_reason,
  }).title;
