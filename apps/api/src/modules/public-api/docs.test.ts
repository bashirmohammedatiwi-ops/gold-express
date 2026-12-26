/** ما يقرؤه المبرمج يطابق ما يعمل، والأمثلة تعمل كما هي */
import { execFile, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  API_ROUTES,
  apiGuideText,
  CREATE_EXAMPLE,
  type ExampleLanguage,
  type NewKey,
  VERIFY_EXAMPLE,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import { newSigningSecret, signedHeaders } from "../webhooks/signing.ts";

let a: ApiWorld;
let key: NewKey;
let origin: string;
let folder: string;
beforeAll(async () => {
  a = await createApiWorld();
  key = await a.newKey({ mode: "test" });
  origin = await a.b.app.listen({ host: "127.0.0.1", port: 0 });
  folder = await mkdtemp(join(tmpdir(), "dahab-examples-"));
});
afterAll(async () => {
  await a.b.close();
  await rm(folder, { recursive: true });
});

test("كل مسار يعمل مكتوب في الدليل وفي OpenAPI، ولا يُنشر مسار من شاشاتنا", async () => {
  const res = await a.b.app.inject({ method: "GET", url: "/v1/openapi.json" });
  const { paths } = res.json<{ paths: Record<string, Record<string, { summary?: string }>> }>();
  const described = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, { summary }]) => {
      expect(summary, path).toBeTruthy();
      return `${method.toUpperCase()} ${path}`;
    }),
  );
  expect(described.sort()).toEqual(Object.keys(API_ROUTES).sort());
  expect(res.body).not.toContain("/api/");
});

test("الدليل نصاً بلغتين، بلا مفتاح", async () => {
  for (const [lang, start] of [
    ["ar", "# الربط مع ذهب اكسبرس"],
    ["en", "# Dahab Express API"],
  ] as const) {
    const res = await a.b.app.inject({ method: "GET", url: `/v1/guide.md?lang=${lang}` });
    expect(res.body.startsWith(start)).toBe(true);
    expect(res.body).toBe(apiGuideText(lang, a.b.config.WEB_ORIGIN));
  }
});

const RUNNERS: Record<ExampleLanguage, { program: string; file: string }> = {
  js: { program: process.execPath, file: "example.mjs" },
  php: { program: "php", file: "example.php" },
  python: { program: "python3", file: "example.py" },
};
/** ما ليس على هذا الجهاز لا يُجرب عليه. وJavaScript موجود دائماً */
const LANGUAGES = (Object.keys(RUNNERS) as ExampleLanguage[]).filter(
  (one) => !spawnSync(RUNNERS[one].program, ["--version"]).error,
);
async function run(language: ExampleLanguage, code: string): Promise<string> {
  const { program, file } = RUNNERS[language];
  const path = join(folder, file);
  await writeFile(path, code);
  const env = { ...process.env, DAHAB_URL: origin, DAHAB_KEY: key.secret, NO_PROXY: "127.0.0.1" };
  return (await promisify(execFile)(program, [path], { env })).stdout.trim();
}

describe.each(LANGUAGES)("مثال %s", (language) => {
  test("ينشئ شحنة، وإعادته تعيدها", async () => {
    const number = await run(language, CREATE_EXAMPLE[language]);
    expect(number).toMatch(/^TEST-/);
    expect(await run(language, CREATE_EXAMPLE[language])).toBe(number);
  });

  test("يقبل توقيعنا، ولو بسر جديد مع القديم، ويرفض غيره", async () => {
    const [ours, other] = [newSigningSecret(), newSigningSecret()];
    const body = '{"type":"ping","note":"مرحبا"}';
    const now = new Date();
    const old = new Date(now.getTime() - 3_600_000);
    const check = (sent: string, at: Date, secrets: string[]) =>
      run(language, callOf(language, sent, signedHeaders({ id: "7", at, body }, secrets), ours));
    expect(await check(body, now, [ours])).toBe("yes");
    expect(await check(body, now, [other, ours])).toBe("yes");
    expect(await check(body, now, [other])).toBe("no");
    expect(await check(`${body} `, now, [ours])).toBe("no");
    expect(await check(body, old, [ours])).toBe("no");
  });
});

/** المثال دالة، وهذا سطر يناديها بما وصل */
function callOf(language: ExampleLanguage, body: string, headers: object, secret: string): string {
  const code = VERIFY_EXAMPLE[language];
  const sent = JSON.stringify(JSON.stringify({ body, headers, secret }));
  switch (language) {
    case "js":
      return `${code}
const sent = JSON.parse(${sent});
console.log(isFromDahab(sent.body, sent.headers, sent.secret) ? "yes" : "no");`;
    case "php":
      return `${code}
$sent = json_decode(base64_decode('${Buffer.from(JSON.stringify({ body, headers, secret })).toString("base64")}'), true);
echo isFromDahab($sent['body'], $sent['headers'], $sent['secret']) ? 'yes' : 'no';`;
    case "python":
      return `${code}
import json
sent = json.loads(${sent})
print("yes" if is_from_dahab(sent["body"].encode(), sent["headers"], sent["secret"]) else "no")`;
  }
}
