/**
 * ما ينتظر حساباً مدفوعاً أو المحامي: مبني، ويبدأ مطفأً، ومفتاح واحد يشغّله.
 * الجدول في docs/deployment.md هو المصدر، فما زاد هناك أو هنا وحده يُفشل الاختبار.
 */
import { readFileSync } from "node:fs";
import type { CompanyLimit, OptionalModule } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";
import { onlyRow } from "../src/db/client.ts";
import { MODULES } from "../src/modules/index.ts";
import { createWorld, type World } from "./world.ts";

const doc = readFileSync(new URL("../../../docs/deployment.md", import.meta.url), "utf8");
const section = doc.split("## مبني ومطفأ").at(1)?.split("\n## ").at(0) ?? "";
/** الخانة الثانية من كل سطر، وفيها اسم المفتاح */
const keys = section
  .split("\n")
  .filter((line) => line.startsWith("| ") && !line.startsWith("| ---"))
  .slice(1)
  .map((line) => line.split("|")[2]?.trim() ?? "");
const inCode = keys.flatMap((key) => key.match(/^`(.+)`$/)?.[1] ?? []);
const settings = inCode.filter((name) => name === name.toUpperCase());
const columns = inCode.filter((name) => name !== name.toUpperCase());
const modules = keys.flatMap((key) => key.match(/^قسم «(.+)»$/)?.[1] ?? []);

let w: World;
let admin: string;
beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
});
afterAll(() => w.close());

test("كل سطر في الجدول مفتاح نعرف كيف نفحصه", () => {
  const known = [...settings, ...columns, ...modules];
  expect(keys.length).toBeGreaterThan(10);
  expect(keys.filter((key) => !known.some((name) => key.includes(name)))).toEqual([
    "حد الشركة في «سلف التجار»",
  ]);
});

test("إعدادات السيرفر: الخادم الحقيقي يبدأ بلا حساب مدفوع ولا بوابة شركات", () => {
  const fresh: Record<string, unknown> = loadConfig({
    DATABASE_URL: "postgres://dahab_app@db/dahab",
    SECRETS_KEY: Buffer.alloc(32).toString("base64"),
    WEB_ORIGIN: "https://dahab.example",
  });
  expect(settings.length).toBeGreaterThan(3);
  for (const name of settings) expect([undefined, "off"], name).toContain(fresh[name]);
});

test("ما يُكتب في .env يصل السيرفر: كل إعداد في الجدول يمرره ملف التشغيل وله سطر في المثال", () => {
  const production = new URL("../../../deploy/production/", import.meta.url);
  const passed = readFileSync(new URL("compose.yml", production), "utf8");
  const example = readFileSync(new URL("settings.example", production), "utf8");
  const named = [...section.matchAll(/`([A-Z][A-Z_]+)(?:=[^`]*)?`/g)].flatMap(
    ([, name]) => name ?? [],
  );
  expect(named).toContain("ASSISTANT_KEY");
  // بدونه يقفل تبديل المفتاح كل الموظفين خارج النظام
  for (const name of [...named, "SECRETS_KEY_OLD"]) {
    expect(passed, name).toMatch(new RegExp(`^ +${name}: `, "m"));
    // عنوان البوابة يُكتب اسماً بلا https
    expect(example, name).toMatch(new RegExp(`^${name.replace("_ORIGIN", "")}=`, "m"));
  }
});

test("الأقسام الاختيارية كلها في الجدول، ولا يعمل واحد منها في شركة جديدة", async () => {
  const optional = MODULES.flatMap(({ optional: about }) => about?.label ?? []);
  expect(modules.toSorted()).toEqual(optional.toSorted());
  const list = (await w.call(admin, "GET", "/api/modules")).json() as OptionalModule[];
  expect(list.map(({ label }) => label).toSorted()).toEqual(optional.toSorted());
  expect(list.filter(({ isOn, switches }) => isOn || switches.length > 0)).toEqual([]);
});

test("تشغيل القسم مفتاح واحد، ولا يُقبل قبل تأكيد ما يسبقه", async () => {
  const list = (await w.call(admin, "GET", "/api/modules")).json() as OptionalModule[];
  for (const { name } of list) {
    const turn = (isReady: boolean) =>
      w.call(admin, "PUT", `/api/modules/${name}/switch`, {
        branchId: null,
        enabled: true,
        isReady,
      });
    expect((await turn(false)).statusCode, name).toBe(422);
    expect((await turn(true)).statusCode, name).toBe(200);
  }
  const after = (await w.call(admin, "GET", "/api/modules")).json() as OptionalModule[];
  expect(after.every(({ isOn }) => isOn)).toBe(true);
});

test("ما يأتي من تجار آخرين يبدأ مغلقاً في القاعدة نفسها", async () => {
  expect(columns.length).toBe(2);
  for (const column of columns) {
    const { rows } = await w.owner.query<{ column_default: string }>(
      `select column_default from information_schema.columns
       where table_name = 'customer_card_settings' and column_name = $1`,
      [column],
    );
    expect(onlyRow(rows).column_default, column).toBe("false");
  }
});

test("لا سلفة قبل أن تكتب الإدارة حد الشركة", async () => {
  const limit = (await w.call(admin, "GET", "/api/advance-limit")).json() as CompanyLimit;
  expect(limit).toMatchObject({ limit: null, granted: 0 });
});
