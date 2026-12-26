import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { dartContracts } from "./dart/contracts.ts";
import { DART_FILE } from "./to-dart.ts";

test("عقود الهاتف كما هي في السيرفر الآن. إذا اختلفت: pnpm contracts:dart", () => {
  expect(readFileSync(DART_FILE, "utf8")).toBe(dartContracts());
});
