/** نسخة التدريب: لا تختلط بالحقيقية، ولا تخرج منها رسالة، وما يُطبع منها يقول إنه تدريب */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { TrainingMessage } from "@dahab/shared";
import { unzipSync } from "fflate";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { claimFolder, clearOlder } from "../src/cli/training-folder.ts";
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

const run = (command: string, env: Record<string, string>) =>
  promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL(`../src/cli/${command}.ts`, import.meta.url))],
    { env: { MIGRATION_DATABASE_URL: OWNER_URL, DATABASE_URL: APP_URL, ...env } },
  );
const reset = (env: Record<string, string>) => run("reset-training", env);

test("سيرفر التدريب لا يعمل على قاعدة حقيقية، ولا مسار لرسائلها في النظام الحقيقي", async () => {
  await expect(buildApp({ ...w.config, TRAINING: true })).rejects.toThrow(/training:reset/);
  expect((await w.app.inject("/api/training/messages")).statusCode).toBe(404);
});

test("أمر الإعادة لا يحذف قاعدة ليست للتدريب", async () => {
  await expect(reset({ TRAINING_PASSWORD: "x" })).rejects.toThrow(/TRAINING=true/);
  await expect(reset({ TRAINING: "true", TRAINING_PASSWORD: "x" })).rejects.toThrow(
    /Nothing was deleted/,
  );
  // ولا القاعدة التي يبنيها بجانبها، إذا حمل اسمها غيرها
  const free = (address: string) => address.replace(/[^/]+$/, "dahab_test_free");
  await w.owner.query("create database dahab_test_free_next");
  try {
    const training = { TRAINING: "true", TRAINING_PASSWORD: "x" };
    const addresses = {
      MIGRATION_DATABASE_URL: free(OWNER_URL),
      DATABASE_URL: free(APP_URL),
    };
    await expect(reset({ ...training, ...addresses })).rejects.toThrow(/_next is not a training/);
  } finally {
    await w.owner.query("drop database dahab_test_free_next");
  }
});

test("البيانات الوهمية لا تدخل قاعدة حقيقية ولو كُتب TRAINING", async () => {
  const production = {
    SECRETS_KEY: randomBytes(32).toString("base64"),
    WEB_ORIGIN: "https://x.iq",
  };
  await expect(run("seed", production)).rejects.toThrow(/TRAINING_PASSWORD/);
  const training = { ...production, TRAINING: "true", TRAINING_PASSWORD: "x" };
  await expect(run("seed", training)).rejects.toThrow(/training:reset/);
});

test("الإعادة تفرغ مجلد صور التدريب مما قبلها، ولا تمس مجلداً بلا علامة", async () => {
  const folder = await mkdtemp(join(tmpdir(), "dahab-training-"));
  await claimFolder(folder);
  await mkdir(join(folder, "ab"));
  await writeFile(join(folder, "ab", "old"), "");
  await utimes(join(folder, "ab", "old"), 0, 0);
  await writeFile(join(folder, "ab", "new"), "");
  await clearOlder(folder, new Date(Date.now() - 60_000));
  expect(await readdir(join(folder, "ab"))).toEqual(["new"]);
  await claimFolder(folder);
  await rm(join(folder, ".training"));
  await expect(claimFolder(folder)).rejects.toThrow(/Nothing was deleted/);
  await rm(folder, { recursive: true });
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
  expect(messages[0]).toMatchObject({ to: phone, text: expect.stringMatching(/\d{6}/) });
  expect((await app.inject("/api/health")).json()).toMatchObject({ isTraining: true });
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
