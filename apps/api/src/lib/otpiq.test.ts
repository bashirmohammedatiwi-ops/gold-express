import { afterEach, expect, test, vi } from "vitest";
import { MessageNotSent, otpiq } from "./otpiq.ts";

const note = vi.fn(async (_key: string, _isOk: boolean) => undefined);
afterEach(() => {
  vi.unstubAllGlobals();
  note.mockClear();
});
const answering = (status: number, body: object) => {
  const fetch = vi.fn(async (_url: string, _request: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const send = (sender?: string) =>
  otpiq({ key: "sk", sender }, { note }).send("07701234567", "ذهب اكسبرس: 123456 رمز");
const failureOf = async (): Promise<MessageNotSent> =>
  send().then(
    () => expect.unreachable(),
    (error) => error,
  );

test("يرسل نصنا كاملاً إلى الرقم الدولي باسم الشركة، وبلا اسم إذا لم يُسجل", async () => {
  const fetch = answering(200, { smsId: "sms-1", remainingCredit: 50_000 });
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

test("يعرف من ينتظر الإعادة: ما رُفض لم يصل، وما خرج وانقطع قد يكون وصل", async () => {
  const whyWhen = async (status: number, error = "") => {
    answering(status, { error });
    return (await failureOf()).why;
  };
  expect(await whyWhen(400, "Phone must be a valid Iraqi number")).toBe("number");
  expect(await whyWhen(400, "Insufficient credit")).toBe("provider");
  expect(await whyWhen(429)).toBe("provider");
  expect(await whyWhen(504)).toBe("unsure");
  const cut = (cause: Error) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause })));
    return failureOf();
  };
  const refused = Object.assign(new Error("connect"), { code: "ECONNREFUSED" });
  expect((await cut(refused)).why).toBe("provider");
  expect((await cut(Object.assign(new Error("reset"), { code: "ECONNRESET" }))).why).toBe("unsure");
});

test("كل إرسال يترك علامته، ورصيد يوشك أن ينتهي يُعرف قبل أن تقف الرموز", async () => {
  answering(200, { remainingCredit: 24_000, paymentType: "prepaid" });
  await send();
  answering(200, { remainingCredit: 0, paymentType: "postpaid" });
  await send();
  // رقم واحد خاطئ ليس عطلاً عندهم
  answering(400, { error: "Phone must be a valid Iraqi number" });
  await failureOf();
  // والرصيد المنتهي يأتي بالرمز نفسه، ويوقف الرسائل كلها
  answering(400, { error: "Insufficient credit" });
  await failureOf();
  answering(500, {});
  await failureOf();
  expect(note.mock.calls).toEqual([
    ["messages", true],
    ["messages_credit", false],
    ["messages", true],
    ["messages_credit", true],
    ["messages", false],
    ["messages", false],
  ]);
});
