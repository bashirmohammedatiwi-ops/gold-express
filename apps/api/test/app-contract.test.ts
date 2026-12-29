/**
 * نسخة التطبيق المنشورة تبقى تعمل بعد كل تغيير في السيرفر.
 * `mobile/release/contract.jsonl` شكل ما تعتمد عليه، يُثبَّت مع كل نشر:
 * FREEZE_APP=<رقم النسخة> pnpm --filter @dahab/api exec vitest run test/app-contract.test.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { OLDEST_APP_BUILD } from "../src/http/app-build.ts";
import {
  breaks,
  type Contract,
  contractOf,
  isForApps,
  type Paths,
  type Shape,
  STAFF_ROUTES,
} from "./app-contract.ts";
import { createWorld, type World } from "./world.ts";

const MOBILE = new URL("../../../mobile/", import.meta.url);
const FROZEN = new URL("release/contract.jsonl", MOBILE);

let w: World;
let now: Contract;

beforeAll(async () => {
  w = await createWorld();
  const { paths } = (await w.call(null, "GET", "/api/openapi.json")).json() as { paths: Paths };
  now = contractOf(paths);
});
afterAll(() => w.close());

function readFrozen(): { build: number; routes: Contract } {
  const [head = "{}", ...lines] = readFileSync(FROZEN, "utf8").trim().split("\n");
  return {
    build: (JSON.parse(head) as { build: number }).build,
    routes: Object.fromEntries(
      lines.map((line) => Object.entries(JSON.parse(line) as Contract)[0] ?? []),
    ),
  };
}

test("السيرفر يخدم آخر نسخة منشورة كما كان يوم نُشرت، إلا إذا أُوقفت كل النسخ التي قبله", () => {
  const { build, routes } = readFrozen();
  const isFree = OLDEST_APP_BUILD > build;
  const found = isFree ? [] : breaks(routes, now);
  expect(
    found,
    `هذا يكسر نسخة ${build} على هواتف الناس. أضف بدل أن تغيّر، أو افتح مساراً جديداً. وإن لم يكن بد: OLDEST_APP_BUILD = ${build + 1}`,
  ).toEqual([]);
  const fresh = Number(process.env.FREEZE_APP);
  if (!fresh) return;
  expect(fresh, "رقم النسخة لا ينقص").toBeGreaterThanOrEqual(Math.max(build, OLDEST_APP_BUILD));
  const lines = Object.keys(now)
    .sort()
    .map((route) => JSON.stringify({ [route]: now[route] }));
  writeFileSync(FROZEN, `${[JSON.stringify({ build: fresh }), ...lines].join("\n")}\n`);
});

test("كل مسار يناديه التطبيقان داخل في العقد", () => {
  const files = ["kit", "courier", "merchant"].flatMap((name) => {
    const root = new URL(`${name}/lib/`, MOBILE);
    const names = readdirSync(root, { recursive: true, encoding: "utf8" });
    return names.filter((file) => file.endsWith(".dart")).map((file) => new URL(file, root));
  });
  const calls = /\.(get|getList|post|postList|put|delete|upload)\(\s*'(\/[^']+)'/g;
  const called = files
    .flatMap((file) => [...readFileSync(file, "utf8").matchAll(calls)])
    .map(([, method = "", path = ""]) => {
      const verb = method.replace("List", "").replace("upload", "post").toUpperCase();
      return `${verb} /api${path.replace(/\$\{[^}]+\}|\$\w+/g, "{}")}`;
    });
  expect(called.length).toBeGreaterThan(60);
  // رسائل التدريب لا مسار لها في السيرفر الحقيقي
  const outside = called.filter((route) => !isForApps(route) && !route.includes("/training/"));
  expect(outside).toEqual([]);
  expect([...STAFF_ROUTES].filter((route) => !(route in now))).toEqual([]);
});

describe("ما يكسر نسخة قديمة وما لا يكسرها", () => {
  const body = { code: "=paid|refused", "note?~": "string" };
  const answer = { state: "=new|done", "note~": "string", items: [{ id: "integer" }] as [Shape] };
  const after = (body: Shape, answer: Shape) => ({
    "POST /api/courier-app/x": { query: {}, body, answer },
  });
  const found = (nextBody: Shape, nextAnswer: Shape) =>
    breaks(after(body, answer), after(nextBody, nextAnswer)).map((line) =>
      line.replace("POST /api/courier-app/x ", ""),
    );

  test("يُضاف حقل ومسار وقيمة، ويخف المطلوب", () => {
    expect(found(body, answer)).toEqual([]);
    expect(
      found(
        { "code?": "=later|paid|refused", "note?~": "string", "more?": "string" },
        { state: "=lost|new", note: "string", items: [{ id: "integer", more: "string" }] },
      ),
    ).toEqual([]);
    expect(breaks({}, after(body, answer))).toEqual([]);
  });

  test("لا يُحذف ما يقرأه القديم أو يرسله، ولا يتغير نوعه، ولا يُطلب منه جديد", () => {
    expect(breaks(after(body, answer), {})).toEqual(["POST /api/courier-app/x: حُذف المسار"]);
    expect(
      found({ code: "=paid", "note?": "string", more: "string" }, { ...answer, items: [{}] }),
    ).toEqual([
      "الطلب.code: لا يقبل refused",
      "الطلب.note: صار مطلوباً",
      "الطلب.more: صار مطلوباً والقديم لا يرسله",
      "الجواب.items[].id: حُذف",
    ]);
    expect(
      found({ code: "=paid|refused" }, { "state?": "integer", "note~": "string", items: "string" }),
    ).toEqual([
      "الطلب.note: لم يعد يُستلم",
      "الجواب.state: صار يغيب أو null",
      "الجواب.state: كان string",
      "الجواب.items: كان list",
    ]);
  });

  test("شكل من أشكال الطلب يبقى مقبولاً ولو زادت الأشكال", () => {
    const answered = { step: "=answer", note: "string" };
    const forms = { "|0": answered, "|1": { step: "=close" } };
    expect(breaks(after(answered, {}), after(forms, {}))).toEqual([]);
    expect(breaks(after(forms, {}), after(answered, {}))).toHaveLength(1);
  });
});
