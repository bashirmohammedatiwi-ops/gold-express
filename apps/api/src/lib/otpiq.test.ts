import { afterEach, expect, test, vi } from "vitest";
import { MessageNotSent, otpiq } from "./otpiq.ts";

afterEach(() => vi.unstubAllGlobals());
const answering = (status: number, body: object) => {
  const fetch = vi.fn(async (_url: string, _request: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const send = (sender?: string) =>
  otpiq({ key: "sk", sender }).send("07701234567", "ذهب اكسبرس: 123456 رمز");
const failureOf = async (): Promise<MessageNotSent> =>
  send().then(
    () => expect.unreachable(),
    (error) => error,
  );

test("يرسل نصنا كاملاً إلى الرقم الدولي باسم الشركة، وبلا اسم إذا لم يُسجل", async () => {
  const fetch = answering(200, { smsId: "sms-1", remainingCredit: 5000 });
  await send("Dahab");
  await send();
  const [named, plain] = fetch.mock.calls.map(([, { body }]) => JSON.parse(String(body)));
  expect(named).toEqual({
    phoneNumber: "9647701234567",
    smsType: "custom",
    provider: "sms",
    customMessage: "ذهب اكسبرس: 123456 رمز",
    senderId: "Dahab",
  });
  expect(plain).not.toHaveProperty("senderId");
});

test("إذا رفضوا يعرف صاحبها أنها لم تُرسل، ويبقى السبب عندنا بلا رقم ولا رمز", async () => {
  answering(400, { error: "Insufficient credit for 9647701234567 text 123456" });
  const failure = await failureOf();
  expect(failure).toBeInstanceOf(MessageNotSent);
  expect(failure.status).toBe(503);
  expect(failure.message).not.toContain("credit");
  expect(String(failure.cause)).toBe("Error: OTPIQ answered 400: Insufficient credit for … text …");
});

test("انقطاع الشبكة رسالة لم تُرسل أيضاً، ولا تُعاد وحدها", async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
  vi.stubGlobal("fetch", fetch);
  expect(await failureOf()).toBeInstanceOf(MessageNotSent);
  expect(fetch).toHaveBeenCalledOnce();
});
