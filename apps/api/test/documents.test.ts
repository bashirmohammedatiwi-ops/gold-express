/**
 * الصفحات التي تعد بشيء عن الكود لا تسبقه ولا تتأخر عنه: docs/phone-apps-api.md وdocs/people.md.
 * مسار أُضيف للتطبيقين، أو اختبار تغيّر اسمه، يُكتب فيهما مع تغييره.
 */
import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_ROLES } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { contractOf, type Paths } from "./app-contract.ts";
import { createWorld, type World } from "./world.ts";

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
/** أسطر الجداول بلا رؤوسها، وكل سطر خاناته */
const rowsOf = (text: string): string[][] =>
  text
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| ---"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
/** الاختبار مكتوب في ملفه بهذا الاسم */
const isIn = (file: string, title: string) =>
  existsSync(new URL(file, ROOT)) && read(file).includes(`"${title}"`);

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

test("كل مسار للتطبيقين له شاشته في الصفحة واختباره، وليس فيها مسار لا نخدمه", async () => {
  const { paths } = (await w.call(null, "GET", "/api/openapi.json")).json() as { paths: Paths };
  const served = Object.keys(contractOf(paths))
    .filter((route) => route.includes(" /api/"))
    .map((route) => route.replace(" /api/", " "));
  const [screens = "", tests = ""] = read("docs/phone-apps-api.md").split("## اختبار كل مسار");
  const routesIn = (text: string) => [
    ...new Set([...text.matchAll(/`((?:GET|POST|PUT|PATCH|DELETE) [^`]+)`/g)].map(([, r]) => r)),
  ];
  expect(routesIn(screens).sort()).toEqual(served.sort());
  expect(routesIn(tests).sort()).toEqual(served.sort());

  const lost = tests
    .split("### `")
    .slice(1)
    .flatMap((part) => {
      const file = part.slice(0, part.indexOf("`"));
      const titles = rowsOf(part).slice(1);
      return titles
        .filter(([, title = ""]) => !isIn(`apps/api/${file}`, title))
        .map((row) => [file, ...row]);
    });
  expect(lost).toEqual([]);
});

test("لكل من يستعمل النظام يوم يمشيه اختبار باسمه", () => {
  const text = read("docs/people.md");
  const people = rowsOf(text).slice(1);
  expect(people).toHaveLength(18);
  const named = [...text.matchAll(/`([\w./-]+\.(?:spec|test)\.ts)` «([^»]+)»/g)];
  expect(named.filter(([, file = "", title = ""]) => !isIn(file, title))).toEqual([]);
  // لكل شخص اختبار مسمّى، ولكل دور جاهز صف
  expect(people.filter((row) => !/`[\w./-]+\.(?:spec|test)\.ts` «/.test(row.at(-1) ?? ""))).toEqual(
    [],
  );
  const kinds = people.map(([who = ""]) => who).join("\n");
  expect(DEFAULT_ROLES.filter(({ label }) => !kinds.includes(label))).toEqual([]);
});
