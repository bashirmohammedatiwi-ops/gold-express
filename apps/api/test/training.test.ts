/** نسخة التدريب: لا تختلط بالحقيقية، ولا تخرج منها رسالة، وما يُطبع منها يقول إنه تدريب */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { TrainingMessage } from "@dahab/shared";
import { unzipSync } from "fflate";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { type ExportDocument, sheet } from "../src/exports/document.ts";
import { Renderer } from "../src/exports/renderer.ts";
import { APP_URL, OWNER_URL } from "./env.ts";
import { createWorld, type World } from "./world.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(async () => {
  await w.owner.query("delete from training_database");
  await w.close();
});

const reset = (env: Record<string, string>) =>
  promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL("../src/cli/reset-training.ts", import.meta.url))],
    { env: { MIGRATION_DATABASE_URL: OWNER_URL, DATABASE_URL: APP_URL, ...env } },
  );

test("سيرفر التدريب لا يعمل على قاعدة حقيقية، ولا مسار لرسائلها في النظام الحقيقي", async () => {
  await expect(buildApp({ ...w.config, TRAINING: true })).rejects.toThrow(/training:reset/);
  expect((await w.app.inject("/api/training/messages")).statusCode).toBe(404);
});

test("أمر الإعادة لا يحذف قاعدة ليست للتدريب", async () => {
  await expect(reset({ TRAINING_PASSWORD: "x" })).rejects.toThrow(/TRAINING=true/);
  await expect(reset({ TRAINING: "true", TRAINING_PASSWORD: "x" })).rejects.toThrow(
    /Nothing was deleted/,
  );
});

test("قاعدة التدريب يرفضها السيرفر الحقيقي، ورمز الدخول منها يظهر على الشاشة", async () => {
  const phone = "07829990001";
  const admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  await w.must(admin, "POST", "/api/merchants", {
    ...{ name: "متجر التدريب", phone, branchId: w.najaf.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  await w.owner.query("insert into training_database values (true)");
  await expect(buildApp(w.config)).rejects.toThrow(/this is the training database/);

  const app = await buildApp({ ...w.config, TRAINING: true, MESSAGES: "off", BACKGROUND: false });
  const asked = await app.inject({
    ...{ method: "POST", url: "/api/merchant-app/auth/code" },
    payload: { phone },
  });
  expect(asked.statusCode).toBe(200);
  const messages = (await app.inject("/api/training/messages")).json<TrainingMessage[]>();
  expect(messages[0]).toMatchObject({ phone, text: expect.stringMatching(/\d{6}/) });
  await app.close();
});

test("ملف من نسخة التدريب عنوانه يقول إنه تدريب", async () => {
  const document: ExportDocument = {
    title: "كشف حساب",
    about: [],
    sheets: [sheet("الحساب", [{ label: "الشحنة", value: (row: string) => row }], ["1"])],
  };
  const { bytes } = await new Renderer(true).render(document, "xlsx");
  const text = Object.values(unzipSync(bytes)).map((part) => new TextDecoder().decode(part));
  expect(text.join("")).toContain("تدريب، بلا قيمة: كشف حساب");
});
