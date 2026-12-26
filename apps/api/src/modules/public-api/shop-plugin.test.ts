import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

let a: ApiWorld;
beforeAll(async () => {
  a = await createApiWorld();
});
afterAll(() => a.b.close());
const get = (path: string) => a.b.app.inject({ method: "GET", url: `/v1/woocommerce/${path}` });

test("تُنزَّل بلا مفتاح، وفيها عنوان هذا السيرفر", async () => {
  const origin = a.b.config.WEB_ORIGIN;
  const res = await get("dahab-express.zip");
  expect([res.statusCode, res.headers["content-type"]]).toEqual([200, "application/zip"]);
  const files = unzipSync(res.rawPayload);
  const names = Object.keys(files);
  expect(names).toContain("dahab-express/includes/Sender.php");
  expect(names).toContain("dahab-express/assets/areas.js");
  expect(names.every((name) => name.startsWith("dahab-express/"))).toBe(true);
  const read = (name: string) => strFromU8(files[`dahab-express/${name}`] ?? new Uint8Array());
  expect(read("server.php")).toContain(`return '${origin}';`);
  expect(read("dahab-express.php")).toContain(` * Update URI: ${origin}/woocommerce`);
});

test("آخر نسخة هي التي في الملف", async () => {
  const latest = (await get("latest.json")).json();
  const [head] = Object.entries(unzipSync((await get("dahab-express.zip")).rawPayload))
    .filter(([name]) => name === "dahab-express/dahab-express.php")
    .map(([, file]) => strFromU8(file));
  expect(head).toContain(` * Version: ${latest.version}\n`);
  expect(latest.package).toBe(`${a.b.config.WEB_ORIGIN}/v1/woocommerce/dahab-express.zip`);
});
