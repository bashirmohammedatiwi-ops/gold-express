/** Firebase أمام سيرفر محلي يقلده: لا اتصال خارجي في الاختبارات */
import { createVerify, generateKeyPairSync } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { fcm, type PushAccount, pushAccount } from "./fcm.ts";
import { createPush, type Push } from "./push.ts";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
let server: Server;
let push: Push;
let signIns = 0;
const received: { path: string; authorization: string; body: string }[] = [];
let status = 200;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.url === "/token") {
      signIns += 1;
      const assertion = new URLSearchParams(body).get("assertion") ?? "";
      const [head, claims, signature] = assertion.split(".");
      const isOurs = createVerify("RSA-SHA256")
        .update(`${head}.${claims}`)
        .verify(publicKey, signature ?? "", "base64url");
      response.writeHead(isOurs ? 200 : 401, { "content-type": "application/json" });
      response.end(JSON.stringify({ access_token: `access-${signIns}` }));
      return;
    }
    const { url: path = "", headers } = request;
    received.push({ path, authorization: headers.authorization ?? "", body });
    response.writeHead(status).end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const file: PushAccount = {
    ...{ project_id: "test-project", client_email: "push@test", private_key: privateKey },
    token_uri: `${address}/token`,
  };
  const written = Buffer.from(JSON.stringify(file)).toString("base64");
  push = fcm(pushAccount.parse(written), address);
});
afterAll(() => server.close());

const send = () =>
  push.send({ token: "phone", title: "عنوان", text: "نص", data: { what: "ticket", id: "7" } });

test("يدخل بتوقيع الحساب مرة، ويرسل العنوان والنص وما يفتحه", async () => {
  expect(await send()).toBe("sent");
  expect(await send()).toBe("sent");
  expect(signIns).toBe(1);
  const [first] = received;
  expect(first).toMatchObject({
    ...{ path: "/v1/projects/test-project/messages:send", authorization: "Bearer access-1" },
  });
  expect(JSON.parse(first?.body ?? "")).toMatchObject({
    message: {
      ...{ token: "phone", data: { what: "ticket", id: "7" } },
      notification: { title: "عنوان", body: "نص" },
    },
  });
});

test("هاتف أُزيل منه التطبيق، ورسالة مرفوضة، وعطل يُعاد بعده", async () => {
  status = 404;
  expect(await send()).toBe("gone");
  status = 400;
  expect(await send()).toBe("refused");
  status = 503;
  await expect(send()).rejects.toThrow("503");
  status = 401;
  await expect(send()).rejects.toThrow("401");
  status = 200;
  expect(await send()).toBe("sent");
  expect(signIns).toBe(2);
});

test("مطفأ حتى يُختار المزوّد، ولا يخرج شيء من نسخة التدريب", () => {
  const PUSH_KEY = undefined;
  expect(createPush({ PUSH: "off", PUSH_KEY, TRAINING: false })).toBeNull();
  expect(createPush({ PUSH: "print", PUSH_KEY, TRAINING: true })).toBeNull();
  expect(createPush({ PUSH: "print", PUSH_KEY, TRAINING: false })).not.toBeNull();
});

test("ملف حساب ناقص لا يبدأ به السيرفر", () => {
  const partial = Buffer.from(JSON.stringify({ project_id: "x" })).toString("base64");
  expect(pushAccount.safeParse(partial).success).toBe(false);
});
