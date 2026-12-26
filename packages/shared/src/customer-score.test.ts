import { describe, expect, test } from "vitest";
import { type CustomerHistory, scoreOf } from "./customer-score.ts";

const history = (over: Partial<CustomerHistory>): CustomerHistory => {
  const counts = { received: 0, refused: 0, unreached: 0, ...over };
  return {
    ...counts,
    receivedWeight: counts.received,
    allWeight: counts.received + counts.refused + counts.unreached,
    isOneSided: false,
    ...over,
  };
};

describe("درجة الزبون", () => {
  test("مثال الوثيقة: 5 حديثة، وواحد حديث واثنان أقدم لم يستلمها، فالدرجة 71", () => {
    const score = scoreOf(history({ received: 5, refused: 2, unreached: 1, allWeight: 7 }));
    expect(score).toEqual({ received: 5, refused: 2, unreached: 1, grade: 71, level: "fair" });
  });

  test.each([
    [{ received: 9, refused: 1 }, 90, "excellent"],
    [{ received: 89, refused: 11 }, 89, "good"],
    [{ received: 3, refused: 1 }, 75, "good"],
    [{ received: 1, refused: 1, unreached: 0 }, null, "new"],
    [{ received: 2, refused: 2 }, 50, "fair"],
    [{ received: 1, refused: 4 }, 20, "call_first"],
    [{ received: 1, refused: 4, isOneSided: true }, null, "one_sided"],
    [{ received: 4, refused: 1, isOneSided: true }, 80, "good"],
    [{}, null, "none"],
  ] as const)("%o", (counts, grade, level) => {
    expect(scoreOf(history(counts))).toMatchObject({ grade, level });
  });
});
