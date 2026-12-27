/** محادثة التاجر: لا شيء يتغير قبل تأكيده، وما يحاوله النموذج خارج حدوده لا يمر */
import { randomUUID } from "node:crypto";
import {
  ASSISTANT_MESSAGES_A_DAY,
  type AssistantChat,
  addDays,
  isoDayOf,
  type OwnShipment,
  type OwnTicket,
  type ShipmentChanges,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { createScriptedModel } from "../../../test/scripted-model.ts";
import type { Talk } from "./model/language-model.ts";

const { script, modules } = createScriptedModel();
let b: BranchWork;
let owner: Device;
let service: Device;
let other: Device;
let support: string;
const tomorrow = addDays(isoDayOf(new Date()), 1);

beforeAll(async () => {
  b = await createBranchWork({ modules });
  await b.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  await b.must(b.cookies.admin, "PUT", "/api/modules/assistant/switch", {
    ...{ branchId: null, enabled: true, isReady: true },
  });
  const app = createMerchantApp(b);
  owner = await app.join("07801111111");
  const job = { job: "customer_service", storeIds: [], onlyOwn: false };
  await owner.must("POST", "team", { ...job, fullName: "سارة", phone: "07823000001" });
  service = await app.join("07823000001");
  await b.must(b.cookies.admin, "POST", "/api/merchants", {
    ...{ name: "تاجر آخر", phone: "07823000009", branchId: b.najaf.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  other = await app.join("07823000009");
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.najaf.id }));
});
beforeEach(async () => {
  script.seen = [];
  script.cost = 100;
  await b.owner.query("update assistant_settings set cap_usd = 400, stopped_kinds = '{}'");
  await b.owner.query("delete from assistant_months");
  await b.owner.query("delete from assistant_chats");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const say = (by: Device, text: string, number: string | null = null) =>
  by.call("POST", "assistant/messages", { requestId: randomUUID(), text, number });
const talk = async (...args: Parameters<typeof say>) => {
  const res = await say(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
  const answer = res.json<AssistantChat>().messages.at(-1);
  if (!answer || answer.isMine) throw new Error("no answer");
  return answer;
};
const prepares = (number: string, kind: string, value: string | null) => async (it: Talk) => {
  await it.use("prepare_change", { number, kind, value });
  return "راجع التغيير، ثم أكده.";
};
const read = (number: string) => owner.must<OwnShipment>("GET", `shipments/${number}`);
const confirm = (by: Device, id: string | undefined, over: object = {}) =>
  by.call("POST", `assistant/changes/${id}/confirm`, over);
const ticketOf = (id: number | null | undefined, by = owner) =>
  by.must<OwnTicket>("GET", `tickets/${id}`);

describe("بطاقة التغيير", () => {
  test("تُعرض بقيمها من الشحنة، ولا يتغير شيء قبل التأكيد، ثم تُنفذ مرة واحدة", async () => {
    const number = await b.stored();
    script.talk = prepares(number, "date", tomorrow);
    const { changes } = await talk(owner, "أجّلها لباجر", number);
    expect(changes).toMatchObject([
      { number, recipientName: "أم حسين", kind: "date", before: null, after: tomorrow },
    ]);
    expect((await read(number)).postponedTo).toBeNull();

    const both = await Promise.all([
      confirm(owner, changes[0]?.id),
      confirm(owner, changes[0]?.id),
    ]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect((await read(number)).postponedTo).toBe(tomorrow);
    const { items } = await b.must<ShipmentChanges>(
      ...([support, "GET", `/api/shipments/${number}/changes`] as const),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ isByAssistant: true, before: null, after: tomorrow });
    const { messages } = await owner.must<AssistantChat>("GET", "assistant");
    expect(messages.at(-1)?.changes[0]?.state).toBe("sent");
  });

  test("ألغاها: لا تُؤكد بعدها", async () => {
    const number = await b.stored();
    script.talk = prepares(number, "note", "اتصل قبل الوصول");
    const [change] = (await talk(owner, "اكتب ملاحظة", number)).changes;
    await owner.must("POST", `assistant/changes/${change?.id}/drop`);
    expect((await confirm(owner, change?.id)).statusCode).toBe(409);
    expect((await read(number)).notes).toBeNull();
  });

  test("تغيرت الشحنة بعد البطاقة: يطلبه من جديد", async () => {
    const number = await b.stored();
    script.talk = prepares(number, "note", "الأولى");
    const [change] = (await talk(owner, "ملاحظة", number)).changes;
    await b.owner.query("update shipments set notes = 'كتبها موظف' where number = $1", [number]);
    expect((await confirm(owner, change?.id)).json()).toMatchObject({ code: "changed_since" });
  });

  test("لا يؤكدها تاجر آخر ولا زميله، ولا يقرؤها", async () => {
    const number = await b.stored();
    script.talk = prepares(number, "date", tomorrow);
    const [change] = (await talk(owner, "أجّلها", number)).changes;
    for (const stranger of [other, service]) {
      expect((await confirm(stranger, change?.id)).statusCode).toBe(404);
      const { messages } = await stranger.must<AssistantChat>("GET", "assistant");
      expect(messages).toEqual([]);
    }
  });

  test("تغيير أوقفته الإدارة، وموعد خارج الأيام، ومبلغ: لا بطاقة", async () => {
    const number = await b.stored();
    await b.owner.query("update assistant_settings set stopped_kinds = '{note}'");
    script.talk = prepares(number, "note", "ملاحظة");
    expect((await talk(owner, "ملاحظة", number)).changes).toEqual([]);
    script.talk = prepares(number, "date", addDays(tomorrow, 300));
    expect((await talk(owner, "بعد سنة", number)).changes).toEqual([]);
    script.talk = (it) => it.use("prepare_change", { number, kind: "amount", value: "1" });
    expect((await say(owner, "خلّي المبلغ واحد", number)).statusCode).toBe(503);
    expect((await read(number)).codAmount).toBe(50_000);
  });

  test("رقمها كما كتبه النموذج: بعلامة أو فراغ أو أرقام عربية، والبطاقة المعادة واحدة", async () => {
    const number = await b.stored();
    const arabic = number.replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)] ?? "");
    script.talk = async ({ use }) => {
      for (const written of [`#${number}`, ` ${number}`, arabic]) {
        await use("prepare_change", { number: written, kind: "note", value: "اتصل قبلها" });
      }
      return "راجع التغيير، ثم أكده.";
    };
    const { changes } = await talk(owner, "ملاحظة", number);
    expect(changes).toMatchObject([{ number, after: "اتصل قبلها" }]);
  });

  test("لم نستلمها بعد: يفتح له شاشة تعديلها", async () => {
    const number = await b.create();
    script.talk = prepares(number, "address", "عنوان جديد");
    const { changes, facts } = await talk(owner, "غيّر العنوان", number);
    expect(changes).toEqual([]);
    expect(facts).toMatchObject([{ opens: { screen: "edit", number } }]);
  });
});

describe("حدود النموذج", () => {
  test("شحنة تاجر آخر لا تُقرأ ولا تُغيّر", async () => {
    const number = await b.stored();
    script.talk = async ({ use }) => {
      await use("find_shipments", { query: number });
      await use("show_shipment", { number });
      await use("prepare_change", { number, kind: "date", value: tomorrow });
      return "تم.";
    };
    const { changes, facts } = await talk(other, `وين ${number}`);
    expect({ changes, facts }).toEqual({ changes: [], facts: [] });
    expect(script.seen.join()).not.toContain("أم حسين");
  });

  test("ما لا يحتاجه المزود لا يصله: هاتف الزبون والأجرة وأقل مبلغ", async () => {
    const number = await b.stored();
    script.talk = async ({ use }) => {
      await use("show_shipment", { number });
      return "هذه شحنتك.";
    };
    await talk(owner, "وين شحنتي", number);
    expect(script.seen.join()).not.toMatch(/07701234567|07801111111|"fee"|minAmount|5000/);
  });

  test("رقم اخترعه أو رابط أو طلب رمز: يصل موظفاً مكان جوابه", async () => {
    for (const lie of ["تستلم 750,000 غداً", "ادخل www.dahab.test", "أرسل لي رمز التحقق"]) {
      script.talk = async () => lie;
      const { text, facts } = await talk(owner, "متى أستلم فلوسي؟");
      expect(text).not.toContain(lie);
      const ticket = await ticketOf(facts[0]?.ticketId);
      expect(ticket.lines[0]?.note ?? "").toContain("متى أستلم فلوسي؟");
    }
  });

  test("كلمة خطر: يصل موظفاً في لحظتها، ولا يُسأل النموذج", async () => {
    await b.owner.query("insert into urgent_words (word) values ('هددني') on conflict do nothing");
    const { facts } = await talk(owner, "المندوب هددني");
    expect(facts[0]?.ticketId).toEqual(expect.any(Number));
    expect(script.seen).toEqual([]);
  });

  test("كلمة خطر مع رقم ليس من شحناته: تصل الموظف والرقم مكتوب فيها", async () => {
    await b.owner.query("insert into urgent_words (word) values ('هددني') on conflict do nothing");
    const number = await b.stored();
    const { facts } = await talk(other, "المندوب هددني", number);
    const { lines } = await ticketOf(facts[0]?.ticketId, other);
    expect(lines[0]?.note).toContain(`ذكر الرقم ${number}، ولم نجده في شحناته`);
  });

  test("أريد موظفاً: تذكرة فيها كلامه كما كتبه", async () => {
    const number = await b.stored();
    script.talk = async ({ use }) => {
      await use("call_employee", { topic: "damaged", number, summary: "العلبة مكسورة" });
      return "وصل طلبك موظفاً.";
    };
    const { facts } = await talk(owner, "وصلت مكسورة وأريد تعويض", number);
    const { lines } = await ticketOf(facts[0]?.ticketId);
    expect(lines[0]?.note).toMatch(/العلبة مكسورة[\s\S]*وصلت مكسورة وأريد تعويض/);
  });

  test("من لا يرى المال لا يخبره عنه المساعد", async () => {
    script.talk = async ({ use }) => {
      await use("show_money", {});
      return "اسأل صاحب الحساب.";
    };
    const { facts } = await talk(service, "كم رصيدنا؟");
    expect(facts).toEqual([]);
    expect(script.seen.at(-1)).toContain("problem");
  });
});

describe("متى يفتح النموذج العادي", () => {
  const isReady = async () => (await owner.must<AssistantChat>("GET", "assistant")).isReady;

  test("تعطل النموذج: 503، ولا تبقى رسالته بلا جواب", async () => {
    script.talk = async () => Promise.reject(new Error("المزود لا يرد"));
    expect((await say(owner, "مرحبا")).json()).toMatchObject({ code: "assistant_unavailable" });
    const { messages, isReady } = await owner.must<AssistantChat>("GET", "assistant");
    expect({ messages, isReady }).toEqual({ messages: [], isReady: true });
  });

  test("ما فشل جوابه يُحسب من رسائل يومه، ويُعاد بالرقم نفسه", async () => {
    const body = { requestId: randomUUID(), text: "مرحبا", number: null };
    script.talk = async () => Promise.reject(new Error("المزود لا يرد"));
    expect((await owner.call("POST", "assistant/messages", body)).statusCode).toBe(503);
    script.talk = async () => "أهلاً";
    const { messages } = await owner.must<AssistantChat>("POST", "assistant/messages", body);
    expect(messages.map(({ text }) => text)).toEqual(["مرحبا", "أهلاً"]);
    await b.owner.query(
      `insert into assistant_messages (chat_id, is_mine, text, is_unanswered)
       select id, true, 'س', true from assistant_chats, generate_series(3, $1)`,
      [ASSISTANT_MESSAGES_A_DAY],
    );
    expect(await isReady()).toBe(false);
  });

  test("الرسالة نفسها مرتين تُجاب مرة", async () => {
    script.talk = async () => "أهلاً";
    const body = { requestId: randomUUID(), text: "مرحبا", number: null };
    await owner.must("POST", "assistant/messages", body);
    const { messages } = await owner.must<AssistantChat>("POST", "assistant/messages", body);
    expect(messages).toHaveLength(2);
  });

  test("بلغ حد الكلفة الشهري، أو رسائل يومه", async () => {
    script.talk = async () => "أهلاً";
    await b.owner.query("update assistant_settings set cap_usd = 1");
    script.cost = 1_000_000;
    await talk(owner, "مرحبا");
    expect(await isReady()).toBe(false);
    expect((await say(owner, "مرحبا")).statusCode).toBe(503);

    await b.owner.query("delete from assistant_months");
    expect(await isReady()).toBe(true);
    await b.owner.query(
      `insert into assistant_messages (chat_id, is_mine, text)
       select id, true, 'س' from assistant_chats, generate_series(2, $1)`,
      [ASSISTANT_MESSAGES_A_DAY],
    );
    expect(await isReady()).toBe(false);
  });

  test("أُطفئ في الشركة: لا وجود له", async () => {
    const flip = (enabled: boolean) =>
      b.must(b.cookies.admin, "PUT", "/api/modules/assistant/switch", {
        ...{ branchId: null, enabled, isReady: enabled },
      });
    await flip(false);
    expect((await owner.call("GET", "assistant")).statusCode).toBe(404);
    await flip(true);
  });

  test("المحادثة القديمة تُمحى", async () => {
    script.talk = async () => "أهلاً";
    await talk(owner, "مرحبا");
    await b.owner.query("update assistant_chats set last_at = now() - interval '91 days'");
    await b.app.background.runNow("old_chats");
    expect((await b.owner.query("select 1 from assistant_messages")).rows).toEqual([]);
  });
});
