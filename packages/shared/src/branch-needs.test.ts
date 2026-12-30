import { expect, test } from "vitest";
import { BRANCH_NEED_CODES, blocking } from "./branch-needs.ts";

test("الهاتف ورقم الإسعاف لا يمنعان البداية، وكل ما عداهما يمنعها", () => {
  expect(blocking(["phone", "emergency"])).toEqual([]);
  expect(blocking(["phone", "areas"])).toEqual(["areas"]);
  expect(blocking(BRANCH_NEED_CODES)).toHaveLength(BRANCH_NEED_CODES.length - 2);
});
