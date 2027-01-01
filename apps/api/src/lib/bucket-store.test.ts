import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BucketStore } from "./bucket-store.ts";
import { tryStore } from "./file-store.ts";

/** مخزن صغير يفهم ما نرسله. busy كم طلباً يرده قبل أن يجيب */
const held = new Map<string, Buffer>();
const seen: { method?: string; signed?: string }[] = [];
let busy = 0;
let server: Server;
let store: BucketStore;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const { method, url = "", headers } = request;
    seen.push({ method, signed: headers.authorization });
    const body = await buffer(request);
    if (busy > 0) {
      busy -= 1;
      return response.writeHead(503).end("SlowDown");
    }
    if (method === "PUT") held.set(url, body);
    if (method === "DELETE") return response.writeHead(held.delete(url) ? 204 : 404).end();
    const found = held.get(url);
    return found ? response.end(found) : response.writeHead(404).end("NoSuchKey");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  store = new BucketStore({
    url: `http://127.0.0.1:${port}/dahab/photos`,
    region: "auto",
    keyId: "id",
    key: "k",
  });
});
afterAll(() => server.close());
beforeEach(() => {
  held.clear();
  seen.length = 0;
  busy = 0;
});

test("يحفظ الملف في مجلده ويقرؤه كما هو، وكل طلب موقّع", async () => {
  const bytes = Buffer.from([0, 255, 13, 10, 7]);
  const key = await store.save(bytes);
  expect([...held.keys()]).toEqual([`/dahab/photos/${key}`]);
  expect(await store.read(key)).toEqual(bytes);
  for (const { signed } of seen) expect(signed).toMatch(/^AWS4-HMAC-SHA256 Credential=id\//);
});

test("حذف ما حُذف من قبل لا يفشل، وقراءته تفشل", async () => {
  const key = await store.save(Buffer.from("x"));
  await store.remove(key);
  await store.remove(key);
  await expect(store.read(key)).rejects.toThrow(/answered 404 to GET/);
});

test("إذا انشغل المخزن يعيد، ولا يحفظ الملف مرتين. وإذا بقي مشغولاً يفشل", async () => {
  busy = 2;
  await store.save(Buffer.from("x"));
  expect(held.size).toBe(1);
  busy = 100;
  await expect(store.save(Buffer.from("y"))).rejects.toMatchObject({
    ...{ status: 503, code: "store_down" },
    cause: { message: expect.stringContaining("answered 503 to PUT") },
  });
});

test("مخزن لا يُوصل إليه عطل خارجي له جواب مفهوم، لا خطأ في النظام", async () => {
  const gone = new BucketStore({
    url: "http://127.0.0.1:1/x",
    region: "auto",
    keyId: "id",
    key: "k",
  });
  await expect(gone.read("a")).rejects.toMatchObject({ status: 503, code: "store_down" });
  await expect(tryStore(gone)).rejects.toMatchObject({ code: "store_down" });
  await tryStore(store);
  expect(held.size).toBe(0);
});
