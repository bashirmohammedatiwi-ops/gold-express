/** ما يحتاجه متجر ليرتبط بمفتاح واحد يُلصق: حسابه، وأجرته، وعنوان إشعاراته، وملصقاته */
import type {
  ApiAccount,
  ApiErrorBody,
  ApiFees,
  ApiShipment,
  ApiWebhook,
  NewKey,
  Webhook,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

let a: ApiWorld;
let live: NewKey;
let trial: NewKey;
type Method = Parameters<ApiWorld["call"]>[0];
const call = <T>(method: Method, path: string, payload?: object, key = live) =>
  a.call<T>(method, path, payload, key.secret);
const codeOf = async (...args: Parameters<typeof call>) => {
  const { status, body } = await call<ApiErrorBody>(...args);
  return `${status} ${body.error.code}`;
};

beforeAll(async () => {
  a = await createApiWorld();
  live = await a.newKey();
  trial = await a.newKey({ mode: "test" });
});
afterAll(() => a.b.close());

test("المفتاح يعرف حسابه وما يستطيعه، ولا يعرف هاتفه ولا ماله", async () => {
  const { body } = await call<ApiAccount>("GET", "account");
  expect(body).toMatchObject({ mode: "live", is_active: true });
  expect(body.can).toEqual({ create_shipments: true, see_fees: true });
  expect(Object.keys(body).sort()).toEqual(["can", "is_active", "mode", "name", "stores"]);
  expect((await call<ApiAccount>("GET", "account", undefined, trial)).body.mode).toBe("test");
  const viewer = await a.newKey({ work: "view" });
  const { can } = (await call<ApiAccount>("GET", "account", undefined, viewer)).body;
  expect(can).toEqual({ create_shipments: false, see_fees: false });
});

test("جدول الأجور يطابق أجرة كل شحنة، وما لا نصله أجرته null", async () => {
  const { items } = (await call<ApiFees>("GET", "fees")).body;
  const quoted = await Promise.all(
    items.map(async ({ id, province_code, fee }) => {
      const sent = { province: province_code, area_id: id };
      const { body } = await call<{ fee?: number }>("POST", "quotes", sent);
      return [fee, body.fee ?? null];
    }),
  );
  expect(quoted.length).toBeGreaterThan(2);
  for (const [fee, asked] of quoted) expect(fee).toBe(asked);
  expect(items.some(({ fee }) => fee !== null)).toBe(true);
  const viewer = await a.newKey({ work: "view" });
  expect(await codeOf("GET", "fees", undefined, viewer)).toBe("403 key_not_allowed");
  expect(await codeOf("GET", "fees?store_id=999")).toBe("422 unknown_store");
});

describe("النظام يسجل عنوان إشعاراته", () => {
  const url = "https://shop.example.com/wp-json/dahab-express/v1/events";
  const ownerSees = () => a.owner.must<Webhook | null>("GET", `keys/${live.key.id}/webhook`);

  test("يعود سر، والربط من جديد يعيد سراً غيره، ويراه صاحب الحساب", async () => {
    const first = await call<ApiWebhook>("PUT", "webhook", { url });
    expect(first).toMatchObject({ status: 200, body: { url } });
    expect(first.body.secret).toMatch(/^whsec_/);
    expect(first.headers["cache-control"]).toBe("no-store");
    const second = await call<ApiWebhook>("PUT", "webhook", { url });
    expect(second.body.secret).not.toBe(first.body.secret);
    expect(await ownerSees()).toMatchObject({ url, state: "new", oldSecretUntil: null });
  });

  test("لا يحوّلها إلى عنوان آخر، ولا إلى شبكتنا", async () => {
    expect(await codeOf("PUT", "webhook", { url: "https://thief.example.com/x" })).toBe(
      "409 webhook_in_use",
    );
    for (const wrong of ["http://shop.example.com", "https://10.0.0.1/x", "ftp://a.b", "x"]) {
      expect(await codeOf("PUT", "webhook", { url: wrong })).toBe("422 invalid_url");
    }
    expect(await ownerSees()).toMatchObject({ url });
  });

  test("يوقفها، ومرة ثانية لا خطأ، ولا يمس مفتاحاً آخر", async () => {
    await call("PUT", "webhook", { url }, trial);
    for (const _ of [1, 2]) expect((await call("DELETE", "webhook")).status).toBe(200);
    expect(await ownerSees()).toBeNull();
    expect(await a.owner.must("GET", `keys/${trial.key.id}/webhook`)).toMatchObject({ url });
  });
});

describe("ملصقات عدة شحنات في ملف واحد", () => {
  const make = async (key: NewKey) =>
    (await call<ApiShipment>("POST", "shipments", a.order(), key)).body.number;

  test.each([
    ["الحقيقي", () => live],
    ["التجريبي", () => trial],
  ])("المفتاح %s", async (_name, keyOf) => {
    const key = keyOf();
    const numbers = [await make(key), await make(key)];
    const { status, headers, res } = await call("GET", `labels?numbers=${numbers}`, undefined, key);
    expect([status, headers["content-type"]]).toEqual([200, "application/pdf"]);
    expect(res.body.startsWith("%PDF")).toBe(true);
    for (const path of [`labels?numbers=${numbers}&`, `shipments/${numbers[0]}/label?`]) {
      const square = await call("GET", `${path}paper=square`, undefined, key);
      expect(square.status).toBe(200);
      expect(square.res.body).toMatch(/\/MediaBox\s*\[0 0 283[.0-9]* 283[.0-9]*\]/);
      const sheet = await call("GET", `${path}paper=a4`, undefined, key);
      expect(sheet.res.body.match(/\/MediaBox\s*\[0 0 595[.0-9]* 841[.0-9]*\]/g)).toHaveLength(1);
      expect((await call("GET", `${path}paper=a5`, undefined, key)).status).toBe(422);
    }
    // المكرر مرة واحدة، والمجهول يُرفض الطلب كله فلا تُنسى شحنة بلا ملصق
    const [one] = numbers;
    expect((await call("GET", `labels?numbers=${one},${one}`, undefined, key)).status).toBe(200);
    expect(await codeOf("GET", `labels?numbers=${one},DX-404`, undefined, key)).toBe(
      "404 not_found",
    );
  });

  test("ليست لغير صاحبها، ولا بلا أرقام", async () => {
    const number = await make(trial);
    expect(await codeOf("GET", `labels?numbers=${number}`)).toBe("404 not_found");
    expect(await codeOf("GET", "labels?numbers=")).toMatch(/^422/);
  });
});
