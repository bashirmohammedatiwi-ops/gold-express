import { randomUUID } from "node:crypto";
import type {
  CaseCounts,
  CaseDetail,
  CasePerson,
  NextTicket,
  TicketCounts,
  TicketDetail,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";
import { actorOf, type Person } from "../../../test/world.ts";
import { tickets } from "../../db/schema/index.ts";

let w: BranchWork;
let supportPerson: Person;
let support: string;
let managerPerson: Person;
let manager: string;
let region: string;
let admin: string;
let merchantId: number;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  supportPerson = await w.addPerson("support", "branch", { branchId: w.basra.id });
  support = await w.signIn(supportPerson);
  managerPerson = await w.addPerson("branch_manager", "branch", { branchId: w.basra.id });
  manager = await w.signIn(managerPerson);
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  // مدير واحد في الفرع، فيُعرف من تصل إليه
  await w.owner.query(
    `update users set is_active = false
     where role = 'branch_manager' and branch_id = $1 and id <> $2`,
    [w.basra.id, managerPerson.id],
  );
  merchantId = (
    await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
      name: "متجر البصرة",
      phone: "07803333333",
      branchId: w.basra.id,
      address: null,
      goodsType: null,
      allowOpen: false,
    })
  ).id;
});
beforeEach(async () => {
  await w.owner.query("alter table ticket_events disable trigger ticket_events_no_change");
  await w.owner.query("delete from ticket_events");
  await w.owner.query("alter table ticket_events enable trigger ticket_events_no_change");
  await w.owner.query("delete from tickets");
  await resetMoney(w);
});
afterAll(() => w.close());

const call = (cookie: string, over: object = {}) =>
  w.call(cookie, "POST", "/api/tickets", {
    requestId: randomUUID(),
    asker: "merchant",
    topic: "payout",
    priority: null,
    number: null,
    merchantId,
    name: null,
    phone: null,
    aboutId: null,
    text: "متى تصل الدفعة؟",
    ...over,
  });
const open = async (over: object = {}, cookie = support): Promise<number> => {
  const res = await call(cookie, over);
  if (res.statusCode !== 201) throw new Error(res.body);
  return res.json().id;
};
const get = (id: number, cookie = admin) =>
  w.must<TicketDetail>(cookie, "GET", `/api/tickets/${id}`);
const step = (cookie: string, id: number, name: string, over: object = {}) =>
  w.call(cookie, "POST", `/api/tickets/${id}/steps`, { step: name, note: "ما قيل", ...over });
const mustStep = async (cookie: string, id: number, name: string, over: object = {}) => {
  const res = await step(cookie, id, name, over);
  if (res.statusCode !== 200) throw new Error(`${name}: ${res.body}`);
};
const tick = () => w.app.background.runNow("ticket_deadlines");
const rowOf = async (id: number) =>
  (await w.owner.query("select * from tickets where id = $1", [id])).rows[0];
const ago = (id: number, column: string, time: string) =>
  w.owner.query(`update tickets set ${column} = now() - interval '${time}' where id = $1`, [id]);
const casesOf = async (kind: string) =>
  (await w.owner.query("select * from cases where kind = $1 and closed_at is null", [kind])).rows;

describe("مكالمة تصير تذكرة", () => {
  test("تصل موظف الدعم في فرع التاجر، ومعها موعد الرد والاسم والهاتف", async () => {
    const res = await call(w.cookies.store, { topic: "statement" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ priority: "normal" });
    expect(new Date(res.json().respondBy).getTime()).toBeGreaterThan(Date.now());
    const ticket = await get(res.json().id);
    expect(ticket).toMatchObject({
      status: "open",
      channel: "phone",
      branchName: "البصرة",
    });
    expect((await rowOf(ticket.id)).owner_id).toBe(supportPerson.id);
    expect(ticket.askerName).toBe(ticket.merchantName);
    expect(ticket.phone).toContain("•");
  });

  test("سؤال الزبون يصل الفرع الذي يوصل له، ومن سجله يراه", async () => {
    const number = await w.stored();
    const id = await open({ asker: "customer", topic: "where_is", number, merchantId: null });
    expect((await get(id, support)).shipment).toMatchObject({ number, status: "at_warehouse" });
    const { rows } = await w.owner.query(
      "select destination_branch_id d from shipments where number = $1",
      [number],
    );
    expect((await rowOf(id)).branch_id).toBe(rows[0].d);
  });

  test("عند إعادة المكالمة لا نخلط الأسماء أو الهاتف أو موعد الرد بمهلة الحل", async () => {
    const body = {
      requestId: randomUUID(),
      asker: "customer",
      name: "سالم علي",
      phone: "07700000811",
      merchantId: null,
      topic: "other",
    };
    const id = await open(body);
    expect((await call(support, { ...body, name: "علي حسن" })).statusCode).toBe(409);
    await mustStep(support, id, "reply");
    expect((await call(support, body)).json()).toMatchObject({ id, reviewStatus: true });
    const requestId = randomUUID();
    await open({ requestId, phone: "07700000811" });
    expect((await call(support, { requestId })).statusCode).toBe(409);
  });
  test("الإرسال مرتين تذكرة واحدة", async () => {
    const requestId = randomUUID();
    expect(await open({ requestId })).toBe(await open({ requestId }));
    expect((await call(admin, { requestId })).statusCode).toBe(409);
  });

  test("هوية الموظف تُفحص قبل البحث والإعادة، ولا تفتح الإعادة المتزامنة إلا تذكرة واحدة", async () => {
    const body = { requestId: randomUUID(), expectedUserId: supportPerson.id };
    for (const over of [body, { ...body, merchantId: null }]) {
      const switched = await call(manager, over);
      expect(switched.statusCode).toBe(409);
      expect(switched.json()).toMatchObject({ code: "work_changed" });
      expect(switched.json()).not.toHaveProperty("id");
    }
    expect((await call(support, { ...body, expectedUserId: "bad" })).statusCode).toBe(422);
    expect((await call(w.cookies.courier, body)).statusCode).toBe(403);
    const [id, again] = await Promise.all([open(body), open(body)]);
    expect(again).toBe(id);
    const switched = await call(manager, body);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect(switched.json()).not.toHaveProperty("id");
    for (const over of [
      { text: "موضوع مختلف تماماً" },
      { phone: "07700000111" },
      { number: await w.stored(), merchantId: null },
    ]) {
      const clash = await call(support, { ...body, ...over });
      expect(clash.statusCode).toBe(409);
      expect(clash.json()).toMatchObject({ code: "request_reused" });
      expect(clash.json()).not.toHaveProperty("id");
    }
    expect((await get(id)).events.filter((e) => e.kind === "opened")).toHaveLength(1);
    const { rows } = await w.owner.query(
      "select 1 from audit_log where action='ticket.opened' and entity_id=$1",
      [String(id)],
    );
    expect(rows).toHaveLength(1);
  });

  test("شحنة المتصل التاجر تطابق اختياره، ويُفحص نطاق الشحنة قبل المقارنة", async () => {
    const number = await w.stored();
    const body = { requestId: randomUUID(), number, topic: "where_is" };
    const mismatch = await call(support, body);
    expect(mismatch.statusCode).toBe(422);
    expect(mismatch.json().fields).toHaveProperty("number");
    expect(mismatch.body).not.toContain("متجر ليان");
    const outside = await call(w.cookies.mosulManager, body);
    expect(outside.statusCode).toBe(422);
    expect(outside.json().fields).toHaveProperty("number");
    expect(outside.body).not.toContain("يطابق");
    const id = await open({ ...body, merchantId: w.shop });
    expect(await rowOf(id)).toMatchObject({ merchant_id: w.shop, branch_id: w.najaf.id });
    expect(await open({ ...body, merchantId: null })).toBe(id);
  });

  test("إذا انتقل التاجر بعد الحفظ لا تكشف الإعادة تذكرة من مصدر لم يعد متاحاً", async () => {
    const body = { requestId: randomUUID(), expectedUserId: supportPerson.id };
    const id = await open(body);
    const move = (branchId: number) =>
      w.owner.query("update merchants set branch_id=$1 where id=$2", [branchId, merchantId]);
    try {
      await move(w.najaf.id);
      const stale = await call(support, body);
      expect(stale.statusCode).toBe(422);
      expect(stale.json().fields).toHaveProperty("merchantId");
      expect(stale.json()).not.toHaveProperty("id");
    } finally {
      await move(w.basra.id);
    }
    expect(await open(body)).toBe(id);
  });

  test("ما لا يُفهم بلا شحنة أو بلا هاتف يُرفض", async () => {
    const fields = async (over: object) => {
      const res = await call(support, over);
      expect(res.statusCode).toBe(422);
      return Object.keys(res.json().fields);
    };
    expect(await fields({ topic: "damaged" })).toEqual(["number"]);
    expect(await fields({ merchantId: null })).toEqual(["merchantId"]);
    expect(await fields({ asker: "customer" })).toEqual(["name"]);
    expect(await fields({ asker: "customer", name: "علي" })).toEqual(["phone"]);
  });

  test("المندوب لا يفتح تذكرة، والمدقق يقرأ ولا يعمل", async () => {
    expect((await call(w.cookies.courier)).statusCode).toBe(403);
    const id = await open();
    const auditor = await w.signIn(await w.addPerson("auditor", "company"));
    expect((await get(id, auditor)).steps).toEqual([]);
    expect((await step(auditor, id, "note")).statusCode).toBe(403);
  });

  test("فرع آخر لا يراها، والقاعدة وحدها تمنعه", async () => {
    const id = await open();
    const other = await w.signIn(await w.addPerson("support", "branch", { branchId: w.najaf.id }));
    expect((await w.call(other, "GET", `/api/tickets/${id}`)).statusCode).toBe(404);
    expect((await step(other, id, "solve")).statusCode).toBe(404);
    expect((await w.call(other, "POST", `/api/tickets/${id}/phone`)).statusCode).toBe(404);
  });
});

describe("الأولوية والمهلة", () => {
  test("كلمة تهديد تجعلها طارئة وتصل المدير، ومهلتها خمس دقائق ولو خارج الدوام", async () => {
    const id = await open({ topic: "other", text: "المندوب هددني ومعه سلاح" });
    const row = await rowOf(id);
    expect(row).toMatchObject({ priority: "emergency", level: 1, owner_id: managerPerson.id });
    expect(row.due_at.getTime() - Date.now()).toBeLessThan(5 * 60_000 + 1000);
  });

  test("أول رد يبدأ مهلة الحل، والرد الثاني لا يمددها", async () => {
    const id = await open();
    const { due_at: first } = await rowOf(id);
    await mustStep(support, id, "reply");
    const { due_at: second } = await rowOf(id);
    expect(second.getTime()).toBeGreaterThan(first.getTime());
    await mustStep(support, id, "reply");
    expect((await rowOf(id)).due_at).toEqual(second);
  });

  test("المتأخرة وحدها تطابق عدّاد الفرع وتصدير الموضوع ولا تشمل المغلقة أو المنتظرة", async () => {
    const late = await open({ text: "دفعة البصرة المتأخرة" });
    const statement = await open({ topic: "statement", text: "اعتراض على سطر الكشف" });
    const early = await open({ text: "دفعة لم يحن موعدها" });
    const elsewhere = await open({ merchantId: w.shop, text: "دفعة النجف المتأخرة" }, admin);
    const waiting = await open({ text: "دفعة تنتظر رداً" });
    await mustStep(support, waiting, "ask");
    const closed = await open({ text: "دفعة تم حلها" });
    await mustStep(support, closed, "solve");
    await mustStep(support, closed, "confirm", { rating: "good" });
    for (const id of [late, elsewhere, waiting, closed]) await ago(id, "due_at", "1 hour");
    await ago(statement, "due_at", "2 hours");
    const ids = async (query = "", cookie = support) => {
      const result = await w.must<{ items: { id: number }[] }>(
        cookie,
        "GET",
        `/api/tickets${query}`,
      );
      return result.items.map(({ id }) => id);
    };
    const branch = `branchId=${w.basra.id}`;
    const filtered = `?late=true&${branch}&topic=payout`;
    expect(await ids()).toEqual([statement, late, early]);
    expect(await ids("?late=false")).toEqual(await ids());
    expect(await ids("?late=true")).toEqual([statement, late]);
    expect(await ids("?view=mine&late=true")).toEqual([statement, late]);
    expect(await ids("?view=waiting&late=true")).toEqual([]);
    expect(await ids("?view=closed&late=true")).toEqual([]);
    expect(await ids(filtered, admin)).toEqual([late]);
    const outside = `?late=true&branchId=${w.najaf.id}`;
    expect(await ids(outside)).toEqual([]);
    expect(await ids(outside, admin)).toEqual([elsewhere]);
    const counts = await w.must<TicketCounts>(admin, "GET", `/api/ticket-counts?${branch}`);
    expect(counts).toMatchObject({ late: 2, views: { open: 3, waiting: 1, closed: 1 } });

    const file = await w.call(admin, "GET", `/api/exports/tickets${filtered}&format=xlsx`);
    expect(file.statusCode).toBe(200);
    const [sheet] = await readXlsx(file.rawPayload);
    const text = sheet?.data.flat();
    expect(text).toContain("دفعة البصرة المتأخرة");
    for (const hidden of [
      "اعتراض على سطر الكشف",
      "دفعة لم يحن موعدها",
      "دفعة النجف المتأخرة",
      "دفعة تنتظر رداً",
      "دفعة تم حلها",
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  test("تجاوزت مهلتها فتصعد حتى الإدارة، وما ينتظر صاحبها لا يصعد", async () => {
    const id = await open();
    for (const level of [1, 2, 3, 3]) {
      await ago(id, "due_at", "1 minute");
      await tick();
      expect(await rowOf(id)).toMatchObject({ level });
    }
    const asked = await open();
    await mustStep(support, asked, "ask");
    await ago(asked, "due_at", "1 minute");
    await tick();
    expect(await rowOf(asked)).toMatchObject({ level: 0, status: "waiting" });
  });

  test("تُرفع الأولوية ولا تُخفض، والطارئ ينتقل إلى المدير", async () => {
    const id = await open({ topic: "approval" });
    expect((await step(support, id, "raise", { priority: "high" })).statusCode).toBe(422);
    await mustStep(support, id, "raise", { priority: "emergency" });
    expect(await rowOf(id)).toMatchObject({ level: 1, owner_id: managerPerson.id });
  });

  test("الموضوع الصحيح قد يرفع الأولوية", async () => {
    const id = await open({ topic: "other" });
    await mustStep(support, id, "retopic", { topic: "money" });
    expect(await rowOf(id)).toMatchObject({ topic: "money", priority: "high" });
    expect((await step(support, id, "retopic", { topic: "damaged" })).statusCode).toBe(422);
  });

  test("كلمات الطوارئ تغيرها الإدارة وحدها", async () => {
    const put = (cookie: string, words: string[]) =>
      w.call(cookie, "PUT", "/api/urgent-words", { words });
    const { words } = await w.must<{ words: string[] }>(admin, "GET", "/api/urgent-words");
    expect(words).toContain("سلاح");
    expect((await put(manager, ["كلمة"])).statusCode).toBe(403);
    expect((await put(admin, [...words, "محامي"])).statusCode).toBe(200);
    expect((await call(support, { text: "سأكلم المحامي غداً" })).json().priority).toBe("emergency");
    await put(admin, words);
  });
});

describe("الجواب والإغلاق", () => {
  test("تُجاب فتنتظر تأكيده، ثم تُغلق بتقييمه، والسيئ يصل المدير", async () => {
    const id = await open();
    await mustStep(support, id, "solve");
    expect(await get(id, support)).toMatchObject({ status: "solved", dueAt: null });
    await mustStep(support, id, "confirm", { rating: "bad", note: "تأخر الرد" });
    expect(await get(id)).toMatchObject({ status: "closed", outcome: "confirmed", rating: "bad" });
    expect((await step(support, id, "review")).statusCode).toBe(409);
    const counts = () => w.must<TicketCounts>(manager, "GET", "/api/ticket-counts");
    expect(await counts()).toMatchObject({ views: { bad: 1, closed: 1 }, rated: { bad: 1 } });
    await mustStep(manager, id, "review");
    expect((await counts()).views.bad).toBe(0);
  });

  test("48 ساعة بلا رد تغلقها، وتُفتح من جديد خلال سبعة أيام فقط", async () => {
    const id = await open();
    await mustStep(support, id, "solve");
    await ago(id, "quiet_since", "47 hours");
    await tick();
    expect(await rowOf(id)).toMatchObject({ status: "solved" });
    await ago(id, "quiet_since", "49 hours");
    await tick();
    expect(await rowOf(id)).toMatchObject({ status: "closed", outcome: "silent" });
    await ago(id, "closed_at", "6 days");
    await mustStep(support, id, "reopen");
    expect(await rowOf(id)).toMatchObject({ status: "open", outcome: null, closed_at: null });
    await mustStep(support, id, "solve");
    await mustStep(support, id, "confirm", { rating: null, note: null });
    await ago(id, "closed_at", "8 days");
    expect((await step(support, id, "reopen")).statusCode).toBe(409);
  });

  test("رد صاحبها يعيدها إلينا بمهلة جديدة", async () => {
    const id = await open();
    await mustStep(support, id, "ask");
    await ago(id, "due_at", "3 days");
    await mustStep(support, id, "answer");
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "open", quiet_since: null });
    expect(row.due_at.getTime()).toBeGreaterThan(Date.now());
  });

  test("التالية أقربها موعداً، وعدد ما أُنجز اليوم", async () => {
    await open();
    const urgent = await open({ topic: "approval" });
    const next = () => w.must<NextTicket>(support, "GET", "/api/tickets/next");
    expect(await next()).toMatchObject({ ticket: { id: urgent }, mine: 2, doneToday: 0 });
    await mustStep(support, urgent, "solve");
    expect(await next()).toMatchObject({ mine: 1, doneToday: 1 });
  });

  test("التذكرة والتالية لا تُخزّنان ولا تُعرضان بعد تبدّل حساب الموظف", async () => {
    const id = await open();
    for (const url of ["/api/tickets/next", `/api/tickets/${id}`]) {
      const read = (expectedUserId: string) =>
        w.app.inject({
          method: "GET",
          url,
          cookies: { dahab_session: support },
          headers: { "x-expected-user-id": expectedUserId },
        });
      const valid = await read(supportPerson.id);
      expect(valid.statusCode).toBe(200);
      expect(valid.headers["cache-control"]).toContain("no-store");
      expect(valid.json()).toMatchObject(url.endsWith("next") ? { ticket: { id } } : { id });
      const stale = await read(managerPerson.id);
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "work_changed" });
      expect(stale.body).not.toContain("متى تصل الدفعة");
      expect((await read("bad")).statusCode).toBe(422);
    }
  });

  test("لا يكشف الهاتف للمدقق أو الحساب المتبدّل أو بعد انتقال التذكرة أو إغلاقها", async () => {
    const id = await open();
    const path = `/api/tickets/${id}/phone`;
    const body = { expectedUserId: supportPerson.id, expectedIsMine: true };
    const auditor = await w.signIn(await w.addPerson("auditor", "company"));
    expect((await w.call(auditor, "POST", path)).statusCode).toBe(403);
    expect((await w.call(support, "POST", path, { expectedUserId: "bad" })).statusCode).toBe(422);
    const denied = async (cookie: string, code: string) => {
      const response = await w.call(cookie, "POST", path, body);
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code });
      expect(response.json()).not.toHaveProperty("phone");
      expect(response.headers["cache-control"]).toBe("no-store");
    };
    await denied(manager, "work_changed");
    const revealed = await w.call(support, "POST", path, body);
    expect(revealed.statusCode).toBe(200);
    expect(revealed.headers["cache-control"]).toBe("no-store");
    expect(revealed.json()).toEqual({ phone: "07803333333" });
    await mustStep(manager, id, "take");
    await denied(support, "ticket_changed");
    await mustStep(manager, id, "solve");
    await mustStep(manager, id, "confirm", { rating: "good" });
    await denied(support, "ticket_closed");
    const { rows } = await w.owner.query(
      "select actor_id from audit_log where action = 'ticket.phone_revealed' and entity_id = $1",
      [String(id)],
    );
    expect(rows).toEqual([{ actor_id: supportPerson.id }]);
  });

  test("كشف هاتف تذكرة خاصة لا يسجل اسم صاحبها في سجل الفرع", async () => {
    const id = await open({ topic: "complaint", aboutId: managerPerson.id });
    const path = `/api/tickets/${id}/phone`;
    expect((await w.call(manager, "POST", path)).statusCode).toBe(404);
    expect(
      (
        await w.call(support, "POST", path, {
          expectedUserId: supportPerson.id,
          expectedIsMine: false,
        })
      ).statusCode,
    ).toBe(200);
    const { rows } = await w.owner.query(
      "select branch_id, actor_id from audit_log where action = 'ticket.phone_revealed' and entity_id = $1",
      [String(id)],
    );
    expect(rows).toEqual([{ branch_id: null, actor_id: supportPerson.id }]);
  });

  test("كشف الهاتف يُسجل باسم من كشفه", async () => {
    const id = await open();
    const { phone } = await w.must<{ phone: string }>(support, "POST", `/api/tickets/${id}/phone`);
    expect(phone).toMatch(/^07\d{9}$/);
    const { rows } = await w.owner.query(
      "select actor_id from audit_log where action = 'ticket.phone_revealed' and entity_id = $1",
      [String(id)],
    );
    expect(rows).toEqual([{ actor_id: supportPerson.id }]);
  });
});

describe("من يعمل عليها", () => {
  test("تبدّل الكاتب أو إسناد التذكرة يوقف الحل والاستلام دون تسجيل خطوة", async () => {
    const id = await open();
    const original = { expectedUserId: supportPerson.id, expectedIsMine: true };
    const take = { expectedUserId: managerPerson.id, expectedIsMine: false };
    const before = (await get(id)).events;
    const switched = await step(manager, id, "solve", original);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect((await get(id)).events).toEqual(before);

    await mustStep(manager, id, "take", take);
    const now = await get(id, manager);
    expect(now).toMatchObject({ status: "open", isMine: true });
    for (const stale of [
      await step(support, id, "solve", original),
      await step(manager, id, "take", take),
    ]) {
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "ticket_changed" });
    }
    expect((await get(id, manager)).events).toEqual(now.events);
    await mustStep(manager, id, "solve", { ...take, expectedIsMine: true });
    expect((await get(id)).status).toBe("solved");
  });

  test("ردان متزامنان على آخر حدث يسجلان رداً واحداً ولو لم يتغير صاحب التذكرة", async () => {
    const id = await open();
    const before = await get(id, support);
    const expectedEventId = before.events.at(-1)?.id;
    expect(expectedEventId).toBeGreaterThan(0);
    const reply = (note: string) =>
      step(support, id, "reply", {
        expectedUserId: supportPerson.id,
        expectedIsMine: true,
        expectedEventId,
        note,
      });
    const answers = ["الجواب الأول", "الجواب الثاني"];
    const results = await Promise.all(answers.map(reply));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.statusCode === 409)?.json()).toMatchObject({
      code: "ticket_changed",
    });
    const updated = await get(id, support);
    expect(updated.events.filter((e) => e.kind === "reply")).toMatchObject([
      { note: answers[results.findIndex((r) => r.statusCode === 200)] },
    ]);
    expect(updated.events.at(-1)?.id).not.toBe(expectedEventId);
    await mustStep(support, id, "reply", { expectedEventId: updated.events.at(-1)?.id });
  });

  test("ملاحظة أحدث تمنع الرد القديم ولا تكشف النسخة لفرع آخر", async () => {
    const id = await open();
    const expectedEventId = (await get(id, support)).events.at(-1)?.id;
    expect(expectedEventId).toBeGreaterThan(0);
    await mustStep(manager, id, "note", { note: "معلومة جديدة" });
    const before = await get(id, support);
    expect(before.events.at(-1)?.kind).toBe("note");
    for (const wrong of [null, 0, -1, "1"])
      expect((await step(support, id, "reply", { expectedEventId: wrong })).statusCode).toBe(422);
    const stale = await step(support, id, "reply", { expectedEventId });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "ticket_changed" });
    const other = await w.signIn(await w.addPerson("support", "branch", { branchId: w.najaf.id }));
    for (const version of [expectedEventId, before.events.at(-1)?.id]) {
      const outside = await step(other, id, "reply", { expectedEventId: version });
      expect(outside.statusCode).toBe(404);
      expect(outside.body).not.toContain("معلومة جديدة");
    }
    expect((await get(id, support)).events).toEqual(before.events);
    await mustStep(support, id, "reply");
  });

  test("محاولتا استلام من شاشة واحدة تنجح إحداهما فقط، ولا تُحفظ توقعات الشاشة في السجل", async () => {
    const id = await open();
    const expected = { expectedUserId: managerPerson.id, expectedIsMine: false };
    const send = () => step(manager, id, "take", expected);
    const responses = await Promise.all([send(), send()]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    expect(responses.find((res) => res.statusCode === 409)?.json()).toMatchObject({
      code: "ticket_changed",
    });
    const ownerId = supportPerson.id;
    await mustStep(manager, id, "assign", {
      ...expected,
      expectedIsMine: true,
      ownerId,
      expectedEventId: (await get(id, manager)).events.at(-1)?.id,
    });
    const { rows } = await w.owner.query(
      "select after from audit_log where action='ticket.assigned' and entity_id=$1",
      [String(id)],
    );
    expect(rows).toEqual([{ after: { step: "assign", ownerId, note: "ما قيل" } }]);
  });

  test("بحث الزملاء بالاسم والدور قبل حد القائمة، والرموز تُطابق حرفياً داخل النطاق", async () => {
    const id = await open();
    const url = `/api/tickets/${id}/colleagues`;
    const search = (q?: string) =>
      w.must<CasePerson[]>(
        support,
        "GET",
        q === undefined ? url : `${url}?q=${encodeURIComponent(q)}`,
      );
    const special = "ZZ أَحـمد ۳ Target %_\\";
    const { rows } = await w.owner.query<{ id: string }>(
      `insert into users(full_name,phone,role,scope,branch_id)
      select case when n>200 then $1 else 'AA '||lpad(n::text,3,'0') end,
        '0789'||lpad(n::text,7,'0'),'support','branch',case when n=202 then $2::int else $3::int end
      from generate_series(1,202) n returning id`,
      [special, w.najaf.id, w.basra.id],
    );
    try {
      const all = await search();
      expect(all).toHaveLength(200);
      expect(all.some((person) => person.name === special)).toBe(false);
      expect(await search("")).toEqual(all.slice(0, 31));
      expect(await search("   ")).toEqual(all.slice(0, 31));
      expect(await search("\0")).toEqual(all.slice(0, 31));
      expect(await search("AA")).toHaveLength(31);
      const underscore = await search("_");
      expect(underscore.map((p) => p.name)).toContain(special);
      expect(underscore.every((p) => p.name.includes("_") || p.role.includes("_"))).toBe(true);
      for (const q of ["  aRGe  ", "%", "\\"]) {
        expect(await search(q)).toMatchObject([{ name: special }]);
      }
      const [hit] = await search("دَعْم احمد ٣");
      expect(hit?.name).toBe(special);
      expect(await search("أحمد متابعه 3")).toEqual([hit]);
      expect(await search("أح\0مد متابعه 3")).toEqual([hit]);
      expect(await search("احمد مدير")).toEqual([]);
      const pinned = (q: string, selectedId: string) =>
        w.must<CasePerson[]>(
          support,
          "GET",
          `${url}?q=${encodeURIComponent(q)}&selectedId=${selectedId}`,
        );
      if (!hit) throw new Error("لم يظهر الزميل المطلوب");
      const kept = await pinned("", hit.id);
      expect(kept).toHaveLength(31);
      expect(kept[0]).toEqual(hit);
      expect(await pinned("AA", hit.id)).toEqual(await search("AA"));
      expect(await pinned("", supportPerson.id)).toEqual(all.slice(0, 31));
      expect((await w.call(support, "GET", `${url}?q=&selectedId=bad`)).statusCode).toBe(422);
      const managers = await search("دير فر");
      expect(managers.map((person) => person.id)).toContain(managerPerson.id);
      expect(await search("x".repeat(100))).toEqual([]);
      expect((await w.call(support, "GET", `${url}?q=${"x".repeat(101)}`)).statusCode).toBe(422);
    } finally {
      await w.owner.query("delete from users where id=any($1::uuid[])", [
        rows.map((row) => row.id),
      ]);
    }
  });

  test("قائمة الزملاء مرتبطة بالحساب وبإمكانية تحويل التذكرة في حالتها الحالية", async () => {
    const id = await open();
    const url = `/api/tickets/${id}/colleagues`;
    const read = (expectedUserId: string) =>
      w.app.inject({
        method: "GET",
        url,
        cookies: { dahab_session: support },
        headers: { "x-expected-user-id": expectedUserId },
      });
    const valid = await read(supportPerson.id);
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    expect(valid.json()).toContainEqual(expect.objectContaining({ id: managerPerson.id }));
    const switched = await read(managerPerson.id);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect(switched.body).not.toContain(managerPerson.id);
    expect((await read("bad")).statusCode).toBe(422);
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
    await mustStep(manager, id, "take");
    expect((await get(id, support)).steps).not.toContain("assign");
    expect((await read(supportPerson.id)).statusCode).toBe(403);
    await mustStep(manager, id, "solve");
    expect((await w.call(manager, "GET", url)).statusCode).toBe(403);
  });

  test("قائمة التحويل والحفظ يستبعدان المحوّل وصاحبها ومن خارج فرعها ومن توقف بعد الاختيار", async () => {
    const id = await open();
    const target = await w.addPerson("support", "branch", { branchId: w.basra.id });
    const outside = await w.addPerson("support", "branch", { branchId: w.najaf.id });
    try {
      const url = `/api/tickets/${id}/colleagues`;
      const candidates = async (cookie: string) =>
        (await w.must<CasePerson[]>(cookie, "GET", url)).map((p) => p.id);
      const current = await candidates(manager);
      expect(current).toContain(target.id);
      expect(current).not.toContain(managerPerson.id);
      expect(current).not.toContain(supportPerson.id);
      expect(current).not.toContain(outside.id);
      expect(await candidates(admin)).not.toContain(outside.id);
      const before = await get(id);
      await w.owner.query("update users set is_active=false where id=$1", [target.id]);
      expect(await candidates(manager)).not.toContain(target.id);
      for (const ownerId of [managerPerson.id, supportPerson.id, target.id, outside.id]) {
        const res = await step(manager, id, "assign", { ownerId });
        expect(res.statusCode).toBe(422);
        expect(res.json().fields).toHaveProperty("ownerId");
      }
      expect((await step(admin, id, "assign", { ownerId: outside.id })).statusCode).toBe(422);
      expect((await get(id)).events).toEqual(before.events);
      await mustStep(support, id, "assign", { ownerId: managerPerson.id });
      expect((await get(id, manager)).isMine).toBe(true);
    } finally {
      await w.owner.query("update users set is_active=false where id in ($1,$2)", [
        target.id,
        outside.id,
      ]);
    }
  });

  test("غير صاحبها يأخذها أولاً، ثم يعمل", async () => {
    const id = await open();
    const second = await w.addPerson("support", "branch", { branchId: w.basra.id });
    const other = await w.signIn(second);
    expect((await step(other, id, "solve")).statusCode).toBe(403);
    await mustStep(other, id, "take");
    await mustStep(other, id, "assign", { ownerId: supportPerson.id });
    const names = await w.must<CasePerson[]>(support, "GET", `/api/tickets/${id}/colleagues`);
    expect(names.map(({ id: who }) => who)).toContain(second.id);
    // المندوب لا يعمل على التذاكر
    const { rows } = await w.owner.query("select id from users where role = 'courier' limit 1");
    expect((await step(support, id, "assign", { ownerId: rows[0].id })).statusCode).toBe(422);
    await w.owner.query("update users set is_active = false where id = $1", [second.id]);
  });

  test("أُوقف صاحبها فتنتقل إلى غيره", async () => {
    const id = await open();
    const gone = await w.addPerson("support", "branch", { branchId: w.basra.id });
    await mustStep(support, id, "assign", { ownerId: gone.id });
    await w.owner.query("update users set is_active = false where id = $1", [gone.id]);
    await tick();
    expect(await rowOf(id)).toMatchObject({ owner_id: supportPerson.id });
  });
});

describe("خسارة أو مال", () => {
  test("لا يُجاب عنها قبل قضيتها، وإغلاق القضية يعيدها لنخبر صاحبها", async () => {
    const id = await open({ topic: "money" });
    expect((await step(support, id, "solve")).statusCode).toBe(403);
    await mustStep(support, id, "to_case", { kind: "statement_dispute", courierId: null });
    const { caseId, status } = await get(id);
    expect(status).toBe("in_case");
    const file = await w.must<CaseDetail>(admin, "GET", `/api/cases/${caseId}`);
    expect(file).toMatchObject({ kind: "statement_dispute", note: "ما قيل" });
    await tick();
    expect((await get(id)).status).toBe("in_case");
    await w.must(admin, "POST", `/api/cases/${caseId}/steps`, {
      step: "close",
      outcome: "solved",
      note: "صُحح السطر",
    });
    await tick();
    const back = await get(id, support);
    expect(back).toMatchObject({ status: "open" });
    expect(back.steps).toContain("solve");
    expect(back.events.at(-1)).toMatchObject({ kind: "case_closed", note: "حُلّت: صُحح السطر" });
  });

  test("لشحنتها قضية من النوع نفسه: ترتبط بها ولا تُفتح ثانية", async () => {
    const number = await w.stored();
    const about = { asker: "customer", topic: "damaged", number };
    const [first, second] = [await open(about, admin), await open(about, admin)];
    for (const id of [first, second]) {
      await mustStep(admin, id, "to_case", { kind: "damaged", courierId: null });
    }
    expect((await rowOf(first)).case_id).toBe((await rowOf(second)).case_id);
  });

  test("رقم الشحنة لا يحدد الشخص المشكو منه", async () => {
    const number = await w.stored();
    const id = await open({ asker: "customer", topic: "complaint", number }, admin);
    expect(
      (await step(admin, id, "to_case", { kind: "complaint", courierId: null })).statusCode,
    ).toBe(422);
    expect(
      (await step(admin, id, "to_case", { kind: "damaged", courierId: supportPerson.id }))
        .statusCode,
    ).toBe(422);
    expect((await rowOf(id)).case_id).toBeNull();
    await mustStep(admin, id, "to_case", { kind: "complaint", courierId: managerPerson.id });
    expect(await casesOf("complaint")).toMatchObject([
      { held_by_id: managerPerson.id, is_private: true },
    ]);
  });

  test("الشكوى تُفتح على صاحبها بالاسم", async () => {
    const id = await open({ topic: "complaint" });
    const body = { kind: "complaint", courierId: null };
    expect((await step(support, id, "to_case", body)).statusCode).toBe(422);
    const { rows } = await w.owner.query(
      "select id from users where role = 'courier' and branch_id = $1 limit 1",
      [w.basra.id],
    );
    await mustStep(support, id, "to_case", { ...body, courierId: rows[0].id });
    expect(await casesOf("complaint")).toMatchObject([{ held_by_id: rows[0].id }]);
  });

  test("من عليه الشكوى لا يراها ولا تصل إليه، ولو كان موظف الدعم", async () => {
    const other = await w.addPerson("support", "branch", { branchId: w.basra.id });
    const cookie = await w.signIn(other);
    try {
      const id = await open({ topic: "complaint", aboutId: supportPerson.id }, cookie);
      expect((await rowOf(id)).owner_id).not.toBe(supportPerson.id);
      expect((await w.call(support, "GET", `/api/tickets/${id}`)).statusCode).toBe(404);
      expect((await get(id, manager)).about).toMatchObject({ id: supportPerson.id });
      const people = await w.must<CasePerson[]>(manager, "GET", `/api/tickets/${id}/colleagues`);
      expect(people.map(({ id }) => id)).not.toContain(supportPerson.id);
      expect((await step(manager, id, "assign", { ownerId: supportPerson.id })).statusCode).toBe(
        422,
      );
      // والقاعدة وحدها تمنعه
      const self = actorOf("support", supportPerson.id, { branchId: w.basra.id });
      const seen = await w.db.asActor(self, (tx) => tx.select({ id: tickets.id }).from(tickets));
      expect(seen.map(({ id }) => id)).not.toContain(id);
      await ago(id, "due_at", "1 minute");
      await tick();
      expect(await rowOf(id)).toMatchObject({ level: 1, owner_id: managerPerson.id });
    } finally {
      await w.owner.query("update users set is_active = false where id = $1", [other.id]);
    }
  });

  test("الشكوى على مدير تصل إلى الإدارة مباشرة، ولا يراها فرعه غير من سجلها", async () => {
    const id = await open({ topic: "complaint", aboutId: managerPerson.id });
    expect(await rowOf(id)).toMatchObject({ is_private: true, level: 3 });
    expect((await get(id, support)).about?.id).toBe(managerPerson.id);
    for (const cookie of [manager, region]) {
      expect((await w.call(cookie, "GET", `/api/tickets/${id}`)).statusCode).toBe(404);
    }
    await mustStep(admin, id, "to_case", { kind: "complaint", courierId: managerPerson.id });
    expect(await casesOf("complaint")).toMatchObject([{ is_private: true }]);
  });

  test("عُرف أنها على المدير عند فتح القضية: تُخفى عنه من لحظتها", async () => {
    const id = await open({ topic: "complaint" });
    expect((await get(id, manager)).about).toBeNull();
    await mustStep(admin, id, "to_case", { kind: "complaint", courierId: managerPerson.id });
    expect((await w.call(manager, "GET", `/api/tickets/${id}`)).statusCode).toBe(404);
    expect(await rowOf(id)).toMatchObject({ is_private: true, about_id: managerPerson.id });
  });

  test("تحويلها للمتابعة يفتح مهمة اتصال", async () => {
    const number = await w.stored();
    const id = await open({ asker: "customer", topic: "where_is", number });
    await mustStep(manager, id, "to_follow_up");
    const { rows } = await w.owner.query(
      `select f.kind, f.note from follow_ups f join shipments s on s.id = f.shipment_id
       where s.number = $1`,
      [number],
    );
    expect(rows).toEqual([{ kind: "asked", note: "ما قيل" }]);
    expect((await rowOf(id)).status).toBe("solved");
  });
});

describe("السبب نفسه يتكرر", () => {
  test("خمس في أسبوع تفتح قضية واحدة للمدير، وما بعدها يُعد فيها", async () => {
    for (let i = 0; i < 4; i++) await open({ topic: "app" });
    expect(await casesOf("repeated_tickets")).toHaveLength(0);
    await open({ topic: "app" });
    const [cause] = await casesOf("repeated_tickets");
    expect(cause).toMatchObject({ branch_id: w.basra.id, owner_id: managerPerson.id });
    expect((await rowOf(await open({ topic: "app" }))).cause_case_id).toBe(cause.id);
    expect(await casesOf("repeated_tickets")).toHaveLength(1);
    const counts = await w.must<CaseCounts>(manager, "GET", "/api/case-counts");
    expect(counts.views.mine).toBe(1);
    await w.must(manager, "POST", `/api/cases/${cause.id}/steps`, {
      step: "close",
      outcome: "solved",
      note: "أصلحنا التحديث",
    });
    await open({ topic: "app" });
    expect(await casesOf("repeated_tickets")).toHaveLength(0);
  });

  test("خمس في اللحظة نفسها قضية واحدة", async () => {
    await Promise.all(Array.from({ length: 5 }, () => open({ topic: "pickup" })));
    expect(await casesOf("repeated_tickets")).toHaveLength(1);
  });
});
