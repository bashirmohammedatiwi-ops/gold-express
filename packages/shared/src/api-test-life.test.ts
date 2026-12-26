import { expect, test } from "vitest";
import { TEST_WAY, type TestState, testStateAfter, testStateText } from "./api-test-life.ts";

const start: TestState = { status: "new", is_returning: false, failure_reason: null };
const walk = (...steps: Parameters<typeof testStateAfter>[1][]) =>
  steps.reduce<TestState | null>((now, step) => now && testStateAfter(now, step), start);

test("طريق «جرّب الآن» يوصلها", () => {
  expect(walk(...TEST_WAY)?.status).toBe("delivered");
});
test("تتعثر ثم تُسلّم، أو ترجع إلى التاجر", () => {
  const failed = walk("picked_up", "arrived", "out_for_delivery", "failed");
  expect(failed && testStateText(failed)).toBe("لم تُسلَّم: لا يرد");
  expect(failed && testStateAfter(failed, "delivered")?.failure_reason).toBeNull();
  const returning = failed && testStateAfter(failed, "returning");
  expect(returning && testStateText(returning)).toBe("راجعة إليك");
  expect(returning && testStateAfter(returning, "returned")?.status).toBe("returned");
});
test("لا قفز، ولا حركة بعد النهاية", () => {
  expect(walk("delivered")).toBeNull();
  expect(walk("picked_up", "arrived", "returned")).toBeNull();
  expect(walk("picked_up", "arrived", "returning", "out_for_delivery")).toBeNull();
  expect(walk(...TEST_WAY, "returning")).toBeNull();
});
