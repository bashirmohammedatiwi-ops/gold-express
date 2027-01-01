import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const SOURCES = [
  "apps/web/src",
  "apps/api/src",
  "packages/shared/src",
  "mobile/courier/lib",
  "mobile/merchant/lib",
  "mobile/kit/lib",
];
/** ما يفهمه النظام من كلام الناس وملفاتهم، لا ما يكتبه لهم */
const READS_PEOPLE = /shipment-upload\.ts|shipment-sentence\.ts|customer-message\.ts|help\/screens/;

/** العمود الأخير من كل جدول في docs/words.md */
const forbidden = readFileSync(join(ROOT, "docs/words.md"), "utf8")
  .split("\n")
  .filter((line) => /^\| (?!-|الشيء)/.test(line))
  .flatMap((line) => line.split("|")[3]?.split("،") ?? [])
  .map((word) => word.trim())
  .filter(Boolean);

const withoutComments = (code: string) =>
  code.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/(^|\s)\/\/.*$/gm, "");

test("للشيء كلمة واحدة: لا نص فيه كلمة تركناها في docs/words.md", () => {
  expect(forbidden.length).toBeGreaterThan(15);
  const found = SOURCES.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
      .filter(
        (file) => /\.(tsx?|dart)$/.test(file) && !/\.test\./.test(file) && !READS_PEOPLE.test(file),
      )
      .flatMap((file) => {
        const text = withoutComments(readFileSync(join(ROOT, folder, file), "utf8"));
        return forbidden.filter((word) => text.includes(word)).map((word) => `${file}: ${word}`);
      }),
  );
  expect(found).toEqual([]);
});

test("تطبيق التاجر يقول «طلب» في كل شاشاته، ولا يقول «شحنة»", () => {
  const folder = join(ROOT, "mobile/merchant/lib");
  const found = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".dart"))
    .flatMap((file) =>
      withoutComments(readFileSync(join(folder, file), "utf8"))
        .split("\n")
        .filter((line) => /شحن/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
  expect(found).toEqual([]);
});
