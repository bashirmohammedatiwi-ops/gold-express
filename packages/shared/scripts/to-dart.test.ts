import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { dartContracts } from "./dart/contracts.ts";
import { DART_FILE } from "./to-dart.ts";

const TYPE = /^(?:(?:abstract|base|final|sealed) )*(?:class|enum|mixin|typedef) (\w+)/gm;

test("عقود الهاتف كما هي في السيرفر الآن. إذا اختلفت: pnpm contracts:dart", () => {
  expect(readFileSync(DART_FILE, "utf8")).toBe(dartContracts());
});

/** اسمان متشابهان يوقفان بناء التطبيقين، ولا يظهر ذلك هنا إلا عند من عنده Flutter */
test("لا يحمل عقدٌ اسم قطعة من واجهة الهاتف", () => {
  const typesIn = (files: string[]) =>
    files.flatMap((file) =>
      Array.from(readFileSync(file, "utf8").matchAll(TYPE), ([, name]) => name),
    );
  const kit = fileURLToPath(new URL("../../../mobile/kit/lib/", import.meta.url));
  const written = typesIn(globSync(`${kit}**/*.dart`).filter((file) => file !== DART_FILE));
  expect(written.length).toBeGreaterThan(0);
  expect(typesIn([DART_FILE]).filter((name) => written.includes(name))).toEqual([]);
});
