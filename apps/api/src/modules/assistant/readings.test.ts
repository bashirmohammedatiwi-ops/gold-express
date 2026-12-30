/** قراءة التذاكر: ما يرد عليه السيرفر، وما يبقى لموظف مهما قال النموذج، ومتى يصير الرد تلقائياً */
import { randomUUID } from "node:crypto";
import {
  type AssistantReviews,
  type AssistantSettings,
  addDays,
  isoDayOf,
  type OwnProblemSent,
  type OwnShipment,
  type OwnTicket,
  type TicketDetail,
  type TicketReading,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { createScriptedModel } from "../../../test/scripted-model.ts";
import { ticketReadings } from "../../db/schema/index.ts";
import * as switches from "../../lib/switches.ts";

const { script, modules } = createScriptedModel();
let b: BranchWork;
let owner: Device;
let support: string;
let merchantId: number;
const tomorrow = addDays(isoDayOf(new Date()), 1);
const flip = (enabled: boolean) =>
  b.must(b.cookies.admin, "PUT", "/api/modules/assistant/switch", {
    ...{ branchId: null, enabled, isReady: enabled },
  });

beforeAll(async () => {
  b = await createBranchWork({ modules });
  await b.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  await flip(true);
  owner = await createMerchantApp(b).join("07801111111");
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.najaf.id }));
  const { rows } = await b.owner.query("select id from merchants where phone = '07801111111'");
  merchantId = rows[0].id;
});
beforeEach(async () => {
  script.seen = [];
  script.read = {};
  await b.owner.query("update tickets set created_at = created_at - interval '1 hour'");
  await b.owner.query("update assistant_settings set cap_usd = 400, automatic_topics = '{}'");
  await b.owner.query("delete from assistant_months");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

/** يكتبه موظف بعد مكالمة، أو يصل من التطبيق */
async function open(topic: string, over: object = {}, channel = "app"): Promise<number> {
  const { id } = await b.must<{ id: number }>(support, "POST", "/api/tickets", {
    ...{ requestId: randomUUID(), asker: "merchant", topic, priority: null, number: null },
    ...{ merchantId, name: null, phone: null, aboutId: null, text: "نص الطلب", ...over },
  });
  await b.owner.query(
    `update tickets set channel = $2, opened_by_member =
       (select id from merchant_members where merchant_id = $3 and job = 'owner') where id = $1`,
    [id, channel, merchantId],
  );
  return id;
}
const reads = () => b.app.background.runNow("ticket_readings");
const get = (id: number) => b.must<TicketDetail>(support, "GET", `/api/tickets/${id}`);
const readingOf = async (id: number) =>
  (await b.must<{ reading: TicketReading | null }>(support, "GET", `/api/tickets/${id}/reading`))
    .reading;
const judge = (id: number, body: object, by = support) =>
  b.call(by, "POST", `/api/tickets/${id}/reading`, body);
const his = (id: number) => owner.must<OwnTicket>("GET", `tickets/${id}`);

describe("ما يجيب عنه السيرفر", () => {
  test("أين شحنتي: جوابه من النظام في الدقيقة نفسها، ويعيدها إلى موظف متى أراد", async () => {
    const number = await b.stored();
    const { ticket } = await owner.must<OwnProblemSent>("POST", "tickets", {
      ...{ requestId: randomUUID(), problem: "late", number, payoutId: null },
      ...{ isCourier: false, text: "وين صارت؟", photoIds: [] },
    });
    script.read = { path: "facts", topic: "where_is", reply: "كلام اخترعه" };
    await reads();
    const seen = await his(ticket.id);
    const answer = seen.lines.at(-1);
    expect(answer).toMatchObject({ kind: "assistant", note: expect.stringContaining(number) });
    expect(answer?.note).not.toContain("اخترعه");
    expect(seen.status).toBe("solved");
    await owner.must("POST", `tickets/${ticket.id}/steps`, {
      step: "answer",
      note: "أريد موظفاً",
      photoIds: [],
    });
    expect((await get(ticket.id)).status).toBe("open");
  });

  test("متى يُدفع لي: بأرقام رصيده", async () => {
    const id = await open("payout");
    script.read = { path: "facts", topic: "payout" };
    await reads();
    expect((await his(id)).lines.at(-1)?.note).toMatch(/لا يوجد مبلغ جاهز/);
  });

  test("من اتصل بنا: الجواب اقتراح للموظف، ولا يُرسل", async () => {
    const id = await open("where_is", { number: await b.stored() }, "phone");
    script.read = { path: "facts", topic: "where_is" };
    await reads();
    expect((await get(id)).status).toBe("open");
    expect(await readingOf(id)).toMatchObject({ reply: expect.any(String), mayJudge: true });
  });

  test("عليها قضية أو معها شكوى: لموظف", async () => {
    const id = await open("where_is", { number: await b.stored() });
    script.read = { path: "facts", topic: "complaint", reply: "نعتذر" };
    await reads();
    expect((await get(id)).status).toBe("open");
    expect((await readingOf(id))?.reply).toBeNull();
  });
});

describe("ما لا يقرره النموذج", () => {
  test("يرفع الأولوية ولا يخفضها", async () => {
    const [low, high] = [await open("other"), await open("other", { priority: "urgent" })];
    script.read = { priority: "high" };
    await reads();
    expect((await get(low)).priority).toBe("high");
    expect((await get(high)).priority).toBe("urgent");
  });

  test("المال والتلف والشكوى تبقى لموظف، ولو قال إن الرد تلقائي", async () => {
    await b.owner.query("update assistant_settings set automatic_topics = '{damaged,money}'");
    const number = await b.stored();
    const ids = [await open("damaged", { number }), await open("money")];
    script.read = { path: "facts", topic: "where_is", reply: "عوضناك" };
    await reads();
    for (const id of ids) {
      expect((await get(id)).status).toBe("open");
      expect((await readingOf(id))?.reply).toBeNull();
    }
  });

  test("الشكوى على شخص لا تُرسل إلى المزود", async () => {
    await open("complaint");
    await reads();
    expect(script.seen).toEqual([]);
  });

  test("طارئ كُتب تحت «شيء آخر» لا يُرسل إلى المزود", async () => {
    await open("other", { text: "المندوب هددني بسكين" });
    await open("other", { text: "حسابي مخترق" });
    await open("other", { priority: "emergency" });
    await reads();
    expect(script.seen).toEqual([]);
  });

  test("إن سبق قارئ لحجز إحداها تُقرأ بقية الدفعة وحدها ولا يُمسّ حجزه", async () => {
    const taken = await open("other", { text: "طلب سبق حجزه" });
    const first = await open("other", { text: "طلب متاح أول" });
    const second = await open("other", { text: "طلب متاح ثان" });
    // نضع حجزاً حقيقياً بعد اختيار المرشحين وقبل الإدراج، بلا اعتماد على توقيت العاملين.
    const original = switches.isModuleOnAt;
    const check = vi
      .spyOn(switches, "isModuleOnAt")
      .mockImplementationOnce(async (tx, name, branch) => {
        await tx.insert(ticketReadings).values({ ticketId: taken, summary: "قراءة سابقة" });
        return original(tx, name, branch);
      });
    try {
      await reads();
    } finally {
      check.mockRestore();
    }
    expect(script.seen).toHaveLength(2);
    expect(script.seen).toEqual(
      expect.arrayContaining([
        expect.stringContaining("طلب متاح أول"),
        expect.stringContaining("طلب متاح ثان"),
      ]),
    );
    const { rows } = await b.owner.query(
      "select ticket_id, summary from ticket_readings where ticket_id = any($1) order by ticket_id",
      [[taken, first, second]],
    );
    expect(rows).toEqual([
      { ticket_id: taken, summary: "قراءة سابقة" },
      { ticket_id: first, summary: "ملخص" },
      { ticket_id: second, summary: "ملخص" },
    ]);
  });

  test("لا تُقرأ مرتين، ولا بعد دقيقتها، ولا وهو مطفأ، ولا بعد حد الكلفة", async () => {
    await open("other");
    await Promise.all([reads(), reads()]);
    expect(script.seen).toHaveLength(1);
    const late = await open("other");
    await b.owner.query(
      "update tickets set created_at = now() - interval '2 minutes' where id = $1",
      [late],
    );
    await reads();
    await flip(false);
    await open("other");
    await b.app.background.runNow("ticket_readings");
    await flip(true);
    await b.owner.query("update assistant_settings set cap_usd = 0");
    await reads();
    expect(script.seen).toHaveLength(1);
  });
});

describe("التغيير داخل التذكرة", () => {
  test("بطاقة يؤكدها صاحبها من تطبيقه، فتُنفذ وتُحل تذكرته", async () => {
    const number = await b.stored();
    const id = await open("other", { number });
    script.read = { path: "change", topic: "change", change: { kind: "date", value: tomorrow } };
    await reads();
    expect((await get(id)).status).toBe("waiting");
    const card = `assistant/tickets/${id}`;
    const { change } = await owner.must<Pick<TicketReading, "change">>("GET", card);
    expect(change).toMatchObject({ kind: "date", after: tomorrow, state: "proposed" });
    await owner.must("POST", `assistant/changes/${change?.id}/confirm`, {});
    const shipment = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    expect(shipment.postponedTo).toBe(tomorrow);
    expect((await his(id)).status).toBe("solved");
  });

  test("قيمة لا تصح: يبقى لموظف", async () => {
    const id = await open("change", { number: await b.stored() });
    script.read = { path: "change", topic: "change", change: { kind: "phone", value: "123" } };
    await reads();
    expect((await get(id)).status).toBe("open");
  });
});

describe("اقتراح الرد", () => {
  const suggested = async (over: object = {}, read: object = {}) => {
    const id = await open("other", over);
    script.read = { topic: "other", reply: "نعود إليك اليوم", ...read };
    await reads();
    return id;
  };

  test("لا تُخزّن قراءة المساعد ولا تظهر لحساب تبدّل", async () => {
    const id = await suggested();
    const { user } = await b.must<{ user: { id: string } }>(support, "GET", "/api/auth/me");
    const read = (expectedUserId: string) =>
      b.app.inject({
        method: "GET",
        url: `/api/tickets/${id}/reading`,
        cookies: { dahab_session: support },
        headers: { "x-expected-user-id": expectedUserId },
      });
    const valid = await read(user.id);
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    expect(valid.json()).toMatchObject({ reading: { reply: "نعود إليك اليوم" } });
    const stale = await read(randomUUID());
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "work_changed" });
    expect(stale.body).not.toContain("نعود إليك اليوم");
    expect((await read("bad")).statusCode).toBe(422);
  });

  test("الحدث الأحدث يمنع إرسال الاقتراح أو رفضه قبل أن يراجعه الموظف", async () => {
    const id = await suggested();
    const expectedEventId = (await get(id)).events.at(-1)?.id;
    expect(expectedEventId).toBeGreaterThan(0);
    await b.must(support, "POST", `/api/tickets/${id}/steps`, {
      step: "note",
      note: "نحتاج تأكيداً جديداً",
    });
    const before = await get(id);
    expect(before.events.at(-1)?.kind).toBe("note");
    const draft = await readingOf(id);
    expect(draft).toMatchObject({ verdict: null, mayJudge: true });
    for (const action of [
      { verdict: "send", text: "نعود إليك اليوم" },
      { verdict: "reject", note: "اقتراح قديم" },
    ]) {
      const response = await judge(id, { ...action, expectedEventId });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: "ticket_changed" });
      expect(await readingOf(id)).toEqual(draft);
      expect((await get(id)).events).toEqual(before.events);
      expect((await get(id)).status).toBe("open");
    }
    const fresh = await judge(id, {
      verdict: "send",
      text: "نعود إليك اليوم",
      expectedEventId: before.events.at(-1)?.id,
    });
    expect(fresh.statusCode).toBe(200);
    expect((await readingOf(id))?.verdict).toBe("sent");
  });

  test("تبدّل الموظف أو الإسناد لا يستهلك اقتراح المساعد بالإرسال أو الرفض", async () => {
    const id = await suggested();
    const { user } = await b.must<{ user: { id: string } }>(support, "GET", "/api/auth/me");
    const expected = { expectedUserId: user.id, expectedIsMine: true };
    const answers = [
      { verdict: "send", text: "نعود إليك اليوم" },
      { verdict: "reject", note: null },
    ];
    for (const answer of answers) {
      const switched = await judge(id, { ...answer, ...expected }, b.cookies.admin);
      expect(switched.statusCode).toBe(409);
      expect(switched.json()).toMatchObject({ code: "work_changed" });
    }
    await b.must(b.cookies.admin, "POST", `/api/tickets/${id}/steps`, { step: "take" });
    for (const answer of answers) {
      const moved = await judge(id, { ...answer, ...expected });
      expect(moved.statusCode).toBe(409);
      expect(moved.json()).toMatchObject({ code: "ticket_changed" });
    }
    expect((await get(id)).status).toBe("open");
    expect((await readingOf(id))?.verdict).toBeNull();
    await b.must(support, "POST", `/api/tickets/${id}/steps`, { step: "take" });
    const expectedEventId = (await get(id)).events.at(-1)?.id;
    const results = await Promise.all(
      answers.map((answer) => judge(id, { ...answer, ...expected, expectedEventId })),
    );
    expect(results.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    const sent = results[0]?.statusCode === 200;
    expect((await readingOf(id))?.verdict).toBe(sent ? "sent" : "rejected");
    expect((await get(id)).status).toBe(sent ? "solved" : "open");
  });

  test("يرسله الموظف كما هو أو بعد تعديله، أو يقول إنه لا يناسب", async () => {
    const [sent, edited, rejected] = [await suggested(), await suggested(), await suggested()];
    expect((await judge(sent, { verdict: "send", text: "نعود إليك اليوم" })).statusCode).toBe(200);
    await judge(edited, { verdict: "send", text: "نعود إليك غداً" });
    await judge(rejected, { verdict: "reject", note: "ليس جواباً" });
    expect((await readingOf(sent))?.verdict).toBe("sent");
    expect((await readingOf(edited))?.verdict).toBe("edited");
    expect((await readingOf(rejected))?.verdict).toBe("rejected");
    expect((await his(edited)).lines.at(-1)?.note).toBe("نعود إليك غداً");
    expect((await get(rejected)).status).toBe("open");
    expect((await judge(sent, { verdict: "reject", note: null })).statusCode).toBe(409);
  });

  test("فيه رقم لم يُكتب: لا يُقترح", async () => {
    const id = await open("other");
    script.read = { reply: "نعوضك 90000" };
    await reads();
    expect((await readingOf(id))?.reply).toBeNull();
  });

  test("فرع آخر لا يرى القراءة ولا يحكم فيها", async () => {
    const id = await suggested();
    const other = await b.signIn(await b.addPerson("support", "branch", { branchId: b.mosul.id }));
    expect((await b.call(other, "GET", `/api/tickets/${id}/reading`)).statusCode).toBe(404);
    expect((await judge(id, { verdict: "send", text: "نعم" }, other)).statusCode).toBe(404);
  });

  test("يصير تلقائياً بعد 95 من 100 وبقرار الإدارة، ويعود اقتراحاً دون 90", async () => {
    await b.owner.query("delete from assistant_changes");
    await b.owner.query("delete from ticket_readings");
    const settings = () =>
      b.must<AssistantSettings>(b.cookies.admin, "GET", "/api/assistant/settings");
    const set = (automaticTopics: string[]) =>
      b.call(b.cookies.admin, "PUT", "/api/assistant/settings", {
        ...{ capUsd: 400, stoppedKinds: [], automaticTopics },
      });
    const verdicts = (verdict: string, count: number) =>
      b.owner.query(
        `with made as (
           insert into tickets (request_id, asker, asker_name, channel, topic, priority, text,
             opened_by_name, due_at, status, phone, closed_at, outcome)
           select gen_random_uuid(), 'merchant', 'س', 'phone', 'other', 'normal', 'س', 'س', now(),
             'closed', '07800000000', now(), 'silent' from generate_series(1, $2) returning id)
         insert into ticket_readings (ticket_id, topic, verdict, judged_at)
         select id, 'other', $1, now() from made`,
        [verdict, count],
      );
    await verdicts("sent", 94);
    expect((await set(["other"])).statusCode).toBe(422);
    await verdicts("sent", 6);
    expect((await settings()).topics).toEqual([
      { topic: "other", agreed: 100, total: 100, mayAutomate: true },
    ]);
    expect((await set(["other"])).statusCode).toBe(200);
    expect((await set(["other", "money"])).statusCode).toBe(422);
    const id = await suggested();
    expect((await his(id)).lines.at(-1)).toMatchObject({ kind: "assistant" });

    // ما فوق العادي لموظف، سواء رفعه الموظف أو المساعد
    const raised = [
      await suggested({ priority: "urgent" }),
      await suggested({}, { priority: "high" }),
    ];
    for (const one of raised) expect((await get(one)).status).toBe("open");

    await verdicts("rejected", 11);
    const after = await suggested();
    expect((await get(after)).status).toBe("open");
    expect((await settings()).automaticTopics).toEqual([]);
  });
});

test("عينة الأسبوع: تراجعها الإدارة وحدها، ولا يحكم فيها اثنان", async () => {
  const headOffice = await b.signIn(await b.addPerson("support", "company"));
  await b.owner.query("delete from assistant_chats");
  await open("other");
  await reads();
  const list = () => b.must<AssistantReviews>(headOffice, "GET", "/api/assistant/reviews");
  const { items } = await list();
  const [one] = items;
  expect(one).toMatchObject({ kind: "ticket", lines: [{ isAssistant: false }, {}] });
  expect((await b.call(support, "GET", "/api/assistant/reviews")).statusCode).toBe(403);
  const review = (isRight: boolean, note: string | null) =>
    b.call(headOffice, "POST", "/api/assistant/reviews", {
      ...{ kind: "ticket", id: one?.id, isRight, note },
    });
  expect((await review(false, null)).statusCode).toBe(422);
  expect((await review(false, "كان يجب أن يسأل")).statusCode).toBe(200);
  expect((await review(true, null)).statusCode).toBe(409);
  expect(await list()).toMatchObject({ reviewed: 1, wrong: 1 });
});
