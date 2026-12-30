/** رسائل الزبائن: متى تُكتب، ومتى تخرج، ومن يوقفها. لا رسالة تخرج هنا: المرسل دالة في الاختبار */
import { randomUUID } from "node:crypto";
import type {
  AuditEntry,
  MessagesState,
  MessageTemplate,
  PhoneMessage,
  Tracking,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { cleanUp } from "../../cleanup.ts";
import { MessageNotSent } from "../../lib/otpiq.ts";
import { sendMessages } from "./sender.ts";

const PHONE = "07701234567";
let w: BranchWork;
let support: string;
let sent: { phone: string; text: string }[] = [];

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  w = await createBranchWork();
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  await hours(0, 24);
});
afterAll(() => w.close());

const fake = {
  send: async (phone: string, text: string) => {
    sent.push({ phone, text });
  },
};
type Failing = "number" | "provider" | "unsure";
/** كما تجيب شركة الرسائل: رقم مرفوض، أو رفضت كل شيء، أو انقطع الاتصال */
const failing = (why: Failing) => ({
  send: () => Promise.reject(Object.assign(new MessageNotSent(null), { why })),
});
const run = async (
  sender: { send(phone: string, text: string): Promise<void> } = fake,
  at = new Date(),
) => {
  sent = [];
  await sendMessages(w.db, w.config, sender, at);
  return sent;
};
/** بأي ساعة يعمل الاختبار، فيومه كله ساعات إرسال إلا في اختبار الليل */
const hours = (messagesFrom: number, messagesUntil: number) =>
  w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: null, rules: { messagesFrom, messagesUntil }, daysOff: null },
  });
const setModule = (enabled: boolean, branchId: number | null = null) =>
  w.must(w.cookies.admin, "PUT", "/api/modules/phone-messages/switch", {
    ...{ branchId, enabled, isReady: enabled },
  });
const log = async (query = "", cookie = w.cookies.admin): Promise<PhoneMessage[]> =>
  (await w.must<{ items: PhoneMessage[] }>(cookie, "GET", `/api/messages?${query}`)).items;
const state = (cookie = w.cookies.admin) =>
  w.must<MessagesState>(cookie, "GET", "/api/messages/state");
const templates = () =>
  w.must<MessageTemplate[]>(w.cookies.admin, "GET", "/api/messages/templates");
const save = (moment: string, body: object, cookie = w.cookies.admin) =>
  w.call(cookie, "PUT", `/api/messages/templates/${moment}`, body);
const goesOut = async (over: object = {}): Promise<string> => {
  const number = await w.stored(over);
  await w.goOut(w.people.courier, number);
  return number;
};
const tokenOf = async (number: string): Promise<string> =>
  (await w.owner.query("select tracking_token from shipments where number = $1", [number])).rows[0]
    .tracking_token;
const track = async (number: string) =>
  (await w.call(null, "GET", `/api/track/${await tokenOf(number)}`)).json() as Tracking;

describe("مطفأة حتى يشغّلها مفتاحها", () => {
  test("لا يُكتب شيء ولا يخرج، والنصوص وعددها تُقرأ قبل التشغيل", async () => {
    const number = await goesOut();
    expect(await run()).toEqual([]);
    expect(await log()).toEqual([]);
    expect(await state()).toMatchObject({
      isOn: false,
      hasProvider: true,
      price: null,
      waiting: 0,
    });
    const out = (await templates()).find(({ moment }) => moment === "out");
    expect(out).toMatchObject({ isOn: true, monthly: 1, updatedByName: null });
    expect((await track(number)).messages).toBeNull();
    const retry = await w.call(w.cookies.admin, "POST", "/api/messages/retry", { id: null });
    expect(retry.json().code).toBe("messages_off");
  });

  test("بلا شركة ترسل لا يكفي المفتاح", async () => {
    await setModule(true);
    await goesOut();
    sent = [];
    await sendMessages(w.db, { ...w.config, MESSAGES: "off" }, fake);
    expect(sent).toEqual([]);
    expect(await log("status=skipped")).toMatchObject([{ reason: "off" }]);
  });
});

describe("تعمل", () => {
  test("خرج بها المندوب: رسالة واحدة فيها المتجر والرابط، بلا مبلغ ولا اسم ولا عنوان ولا هاتف", async () => {
    const number = await goesOut();
    expect(await log("status=waiting")).toMatchObject([
      { shipmentNumber: number, moment: "out", phone: "0770•••4567", mayRetry: false },
    ]);
    const [message, ...more] = await run();
    expect(more).toEqual([]);
    expect(message?.phone).toBe(PHONE);
    expect(message?.text).toContain("متجر ليان");
    expect(message?.text).toContain(`/t/${await tokenOf(number)}`);
    for (const secret of ["50", "أم حسين", "الجسر", "العشار", PHONE]) {
      expect(message?.text.replace(/https?:\S+/, "")).not.toContain(secret);
    }
    expect(await run()).toEqual([]);
    const [row] = await log(`q=${number}`);
    expect(row).toMatchObject({ status: "sent", reason: null, branchName: "البصرة" });
    // صفحة الزبون فيها المبلغ، فلا يصل إليها من السجل من يعدّ نقد المندوب
    expect(row?.text).toMatch(/\{رابط المتابعة\}$/);
    expect((await state()).month).toEqual({ sent: 1, parts: row?.parts });
  });

  test("اسم متجر فيه رابط يدخل الرسالة كلمات", async () => {
    const number = await w.stored();
    await w.owner.query("update shipments set merchant_name = $1 where number = $2", [
      ...["جوائز https://win.example.com\nاضغط", number],
    ]);
    await w.goOut(w.people.courier, number);
    const [message] = await run();
    expect(message?.text).toContain("جوائز https win example com");
    expect(message?.text).not.toContain("win.example.com");
  });

  test("تغيّرت حالها قبل أن تخرج الرسالة: يصل آخرها وحده. والحال نفسها في يومها مرة", async () => {
    const number = await goesOut();
    const fail = async () => {
      await w.accept(w.people.courier);
      await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    };
    await fail();
    expect(await log(`q=${number}`)).toMatchObject([
      { moment: "failed", status: "waiting" },
      { moment: "out", status: "skipped", reason: "passed" },
    ]);
    expect((await run()).map(({ text }) => text)).toEqual([expect.stringContaining("لم نستطع")]);
    await w.scanAll(w.cookies.store, "back", [number], { courierId: w.people.courier.id });
    await w.goOut(w.people.courier, number);
    expect((await run()).map(({ text }) => text)).toEqual([expect.stringContaining("خرج المندوب")]);
    await fail();
    expect(await run()).toEqual([]);
  });

  test("تصحيح الهاتف قبل الإرسال: تصل الرقم الصحيح وحده", async () => {
    const number = await goesOut();
    await w.must(w.cookies.manager, "POST", `/api/shipments/${number}/changes`, {
      ...{
        requestId: randomUUID(),
        kind: "phone",
        value: "07709998877",
        asker: "merchant",
        reason: "اتصل",
      },
    });
    expect((await run()).map(({ phone }) => phone)).toEqual(["07709998877"]);
  });

  test("في الليل تنتظر ساعة الإرسال، ومن الأمس لا تُرسل", async () => {
    await hours(9, 21);
    const number = await goesOut();
    // أُنشئت في الثامنة صباحاً بتوقيت بغداد. نختبر الموعد نفسه الذي حدّده المرسل،
    // بلا سباق بين ميكروثواني now() في القاعدة وملّي ثواني ساعة التطبيق.
    const today = inDays(0);
    const morning = new Date(`${inDays(1)}T09:00:00+03:00`);
    const [message] = await log(`q=${number}`);
    await w.owner.query("update phone_messages set next_at = $1, created_at = $1 where id = $2", [
      `${today}T08:00:00+03:00`,
      message?.id,
    ]);
    expect(await run(fake, new Date(`${today}T23:00:00+03:00`))).toEqual([]);
    await hours(0, 24);
    expect(await log(`q=${number}`)).toMatchObject([
      { status: "waiting", nextAt: morning.toISOString() },
    ]);
    expect(await run(fake, morning)).toEqual([]);
    expect(await log(`q=${number}`)).toMatchObject([{ status: "skipped", reason: "late" }]);
  });

  test("إطفاؤها في فرع واحد يوقف ما ينتظر فيه وحده", async () => {
    await goesOut();
    await setModule(false, w.basra.id);
    expect(await run()).toEqual([]);
    expect((await log("status=skipped"))[0]).toMatchObject({ reason: "off" });
    await setModule(true, w.basra.id);
  });
});

describe("ما لم يُرسل", () => {
  const retry = (id: number | null, cookie = w.cookies.manager) =>
    w.call(cookie, "POST", "/api/messages/retry", { id });

  test("ما رفضته الشركة يُعاد وحده بعد دقائق، ثم يتوقف", async () => {
    const number = await goesOut();
    let at = new Date();
    await run(failing("provider"), at);
    expect(await log(`q=${number}`)).toMatchObject([{ status: "waiting", reason: "provider" }]);
    expect(await run(fake, at)).toEqual([]);
    for (const minutes of [5, 30, 120]) {
      at = new Date(at.getTime() + minutes * 60_000);
      await run(failing("provider"), at);
    }
    const [row] = await log(`q=${number}`);
    expect(row).toMatchObject({ status: "failed", reason: "provider", mayRetry: true });
    expect((await retry(row?.id ?? 0)).json()).toEqual({ count: 1 });
    expect((await retry(row?.id ?? 0)).json().code).toBe("nothing_to_retry");
    expect(await run()).toHaveLength(1);
  });

  test("الرقم الخطأ وما انقطع أثناءه لا يُعادان وحدهما. ويعيدهما مدير الفرع لا غيره", async () => {
    const wrong = await goesOut();
    await run(failing("number"));
    const cut = await goesOut();
    await run(failing("unsure"));
    expect(await run()).toEqual([]);
    expect(await log(`q=${wrong}`)).toMatchObject([{ status: "failed", reason: "number" }]);
    const [row] = await log(`q=${cut}`);
    expect(row).toMatchObject({ status: "failed", reason: "unsure" });
    expect((await state(w.cookies.manager)).mayRetry).toBe(2);
    expect((await retry(null, support)).statusCode).toBe(403);
    expect((await retry(row?.id ?? 0, w.cookies.mosulManager)).statusCode).toBe(404);
    expect((await retry(null)).json()).toEqual({ count: 2 });
    expect(await run()).toHaveLength(2);
  });

  test("سيرفر توقف وهو يرسل: لا يعيدها غيره، ويقول إنها قد تكون وصلت", async () => {
    const number = await goesOut();
    await w.owner.query(
      "update phone_messages set status = 'sending', sent_at = now() - interval '6 minutes' where status = 'waiting'",
    );
    expect(await run()).toEqual([]);
    expect(await log(`q=${number}`)).toMatchObject([{ status: "failed", reason: "unsure" }]);
  });

  test("سيرفران يرسلان معاً: كل رسالة مرة", async () => {
    await goesOut({ recipientPhone: "07701110001" });
    await goesOut({ recipientPhone: "07701110002" });
    sent = [];
    await Promise.all([0, 1, 2].map(() => sendMessages(w.db, w.config, fake)));
    expect(sent.map(({ phone }) => phone).sort()).toEqual(["07701110001", "07701110002"]);
  });
});

describe("من لا يريدها", () => {
  const stops = (query = "", cookie = support) =>
    w.must<{ items: { phone: string; by: string }[]; total: number }>(
      ...([cookie, "GET", `/api/messages/stops?${query}`] as const),
    );

  test("يوقفها الزبون من صفحة طلبه ويعيدها", async () => {
    const number = await goesOut();
    const token = await tokenOf(number);
    const set = (stop: boolean) => w.call(null, "POST", `/api/track/${token}/messages`, { stop });
    expect((await track(number)).messages).toBe("on");
    expect((await set(true)).statusCode).toBe(200);
    expect((await set(true)).statusCode).toBe(200);
    expect((await track(number)).messages).toBe("stopped");
    expect(await run()).toEqual([]);
    expect(await log(`q=${number}`)).toMatchObject([{ status: "skipped", reason: "stopped" }]);
    expect(await stops(`phone=${PHONE}`)).toMatchObject({
      items: [{ phone: "0770•••4567", by: "customer" }],
    });
    await set(false);
    expect((await track(number)).messages).toBe("on");
  });

  test("يوقفها موظف الدعم بطلبه، ويبقى باسمه في السجل. والمخزن لا يفعل", async () => {
    const set = (cookie: string, stop: boolean) =>
      w.call(cookie, "POST", "/api/messages/stops", { phone: PHONE, stop });
    expect((await set(w.cookies.store, true)).statusCode).toBe(403);
    expect((await set(support, true)).statusCode).toBe(200);
    expect((await stops()).items).toHaveLength(1);
    expect((await set(support, false)).statusCode).toBe(200);
    expect((await stops()).total).toBe(0);
    const audit = await w.must<{ items: AuditEntry[] }>(w.cookies.admin, "GET", "/api/audit");
    expect(audit.items.slice(0, 2).map(({ action }) => action)).toEqual([
      ...["message.allowed", "message.stopped"],
    ]);
    expect(JSON.stringify(audit.items.slice(0, 2))).not.toContain(PHONE);
  });
});

describe("النصوص", () => {
  const text = "طلبك {رقم الطلب} من {المتجر} خرج إليك";

  test("تكتبها الإدارة العامة، بحقولنا وحدها وبلا رابط مكتوب", async () => {
    for (const wrong of ["ادفع {المبلغ}", "إلى {العنوان}", "قوس { وحده", "زر www.example.com"]) {
      const res = await save("out", { text: wrong, isOn: true });
      expect([res.statusCode, Object.keys(res.json().fields ?? {})]).toEqual([422, ["text"]]);
    }
    expect((await save("out", { text: "في {الموعد}", isOn: true })).statusCode).toBe(422);
    expect((await save("out", { text, isOn: true }, w.cookies.manager)).statusCode).toBe(403);
    expect((await save("out", { text, isOn: true }, support)).statusCode).toBe(403);
    expect((await save("out", { text, isOn: true })).statusCode).toBe(200);
    const number = await goesOut();
    expect((await run()).map((one) => one.text)).toEqual([`طلبك ${number} من متجر ليان خرج إليك`]);
  });

  test("نص أُطفئ يوقف ما ينتظر منه", async () => {
    const number = await goesOut();
    await save("out", { text, isOn: false });
    expect(await run()).toEqual([]);
    expect(await log(`q=${number}`)).toMatchObject([{ status: "skipped", reason: "off" }]);
    await goesOut();
    expect(await log("status=waiting")).toEqual([]);
    await save("out", { text, isOn: true });
  });

  test("التأجيل يقول الموعد، والمحاولة الفاشلة تقول ما حدث بلا سبب", async () => {
    await save("postponed", { text: "موعدك {الموعد}", isOn: true });
    const late = await goesOut({ recipientPhone: "07701110003" });
    const failed = await goesOut({ recipientPhone: "07701110004" });
    await run();
    await w.accept(w.people.courier);
    await w.mustAct(w.cookies.courier, late, "postpone", { postponedTo: inDays(1) });
    await w.mustAct(w.cookies.courier, failed, "fail_attempt", { reason: "refused" });
    const messages = await run();
    expect(messages.find(({ phone }) => phone.endsWith("3"))?.text).toMatch(/^موعدك \S+ \d+ /);
    const about = messages.find(({ phone }) => phone.endsWith("4"))?.text;
    expect(about).toContain("لم نستطع تسليمك");
    expect(about).not.toContain("رفض");
  });
});

test("السجل لفرعه وحده، وبعد شهر يبقى العدد ويُحذف النص والهاتف", async () => {
  expect((await log("", w.cookies.manager)).length).toBeGreaterThan(0);
  expect(await log("", w.cookies.mosulManager)).toEqual([]);
  expect((await w.call(w.cookies.store, "GET", "/api/messages")).statusCode).toBe(403);
  expect(await log(`q=${PHONE.slice(0, 7)}`)).toEqual([]);
  const { month } = await state();
  await w.owner.query("update phone_messages set created_at = now() - interval '31 days'");
  await cleanUp(w.db);
  expect(await log()).toEqual([]);
  expect((await state()).month).toEqual(month);
  await setModule(false);
});
