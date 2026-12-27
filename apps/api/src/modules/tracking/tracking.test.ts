import { randomUUID } from "node:crypto";
import {
  addDays,
  type CaseDetail,
  type CourierAppDay,
  isoDayOf,
  type ShipmentChanges,
  type Ticket,
  type TicketDetail,
  TRACK_NOTES_PER_DAY,
  type Tracking,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Person } from "../../../test/world.ts";
import { cleanUp } from "../../cleanup.ts";

let w: BranchWork;
let courier: Person;
let support: string;
const today = isoDayOf(new Date());
const tomorrow = addDays(today, 1);

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
});
beforeEach(() => w.owner.query("truncate tracking_links, shipment_changes, tickets cascade"));
afterAll(() => w.close());

const tokenOf = async (number: string): Promise<string> => {
  const { rows } = await w.owner.query("select tracking_token from shipments where number = $1", [
    number,
  ]);
  return rows[0].tracking_token;
};
const digitsOf = async (number: string): Promise<string> => {
  const { rows } = await w.owner.query("select recipient_phone from shipments where number = $1", [
    number,
  ]);
  return rows[0].recipient_phone.slice(-4);
};
/** متصفح الزبون: بلا دخول ولا كوكي */
const send = (method: "GET" | "POST" | "PUT", url: string, payload?: object) =>
  w.app.inject({ method, url: `/api/track/${url}`, ...(payload && { payload }) });
async function open(number: string, keys: string[] = []): Promise<Tracking> {
  const res = await send("GET", `${await tokenOf(number)}?keys=${keys.join(",")}`);
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json();
}
const choose = async (number: string, day: string, requestId = randomUUID()) =>
  send("POST", `${await tokenOf(number)}/day`, { requestId, day });
async function report(number: string, problem: string, over: object = {}) {
  const digits = await digitsOf(number);
  return send("POST", `${await tokenOf(number)}/reports`, {
    ...{ requestId: randomUUID(), problem, digits, text: null, ...over },
  });
}
async function reported(number: string, problem: string, over: object = {}): Promise<string> {
  const res = await report(number, problem, over);
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().key;
}
const stepOn = async (number: string, key: string, body: object) =>
  send("POST", `${await tokenOf(number)}/reports/${key}/steps`, body);
const ticketsOf = async (view: string) =>
  (await w.must<{ items: Ticket[] }>(support, "GET", `/api/tickets?view=${view}`)).items;

async function out(): Promise<string> {
  const number = await w.stored();
  await w.goOut(courier, number);
  await w.accept(courier);
  return number;
}
async function delivered(): Promise<string> {
  const number = await out();
  await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
  return number;
}

describe("ما يراه", () => {
  test("يوم وصولها: المبلغ والساعات ورقم المندوب، ولا هاتفه ولا عنوانه", async () => {
    const number = await out();
    const page = await open(number);
    expect(page).toMatchObject({
      ...{ number, isTest: false, title: "يصلك اليوم", amount: 50_000, deliveredAt: null },
      ...{ courier: { phone: courier.phone }, place: "ask", hasReceipt: false },
    });
    expect(page.hours).not.toBeNull();
    const { rows } = await w.owner.query(
      "select recipient_phone, address, recipient_name, tracking_token from shipments where number = $1",
      [number],
    );
    const sent = JSON.stringify(page);
    for (const secret of Object.values(rows[0])) expect(sent).not.toContain(secret);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
  });

  test("في المخزن لا يعد بيوم ولا يظهر رقم أحد", async () => {
    const page = await open(await w.stored());
    expect(page).toMatchObject({ courier: null, hours: null, days: [], problems: ["other"] });
    expect(page.title).not.toContain("اليوم");
  });

  test("رقم المندوب يختفي بعد إقفال يومه، ويظهر يوم المحاولة القادمة", async () => {
    const number = await out();
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    expect((await open(number)).courier).not.toBeNull();
    const session = await w.openSession(w.cookies.witness, "keep", { courierId: courier.id });
    const { rows } = await w.owner.query("select number from shipments where holder_user_id = $1", [
      courier.id,
    ]);
    for (const held of rows) await w.scan(w.cookies.witness, session, held.number);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    const page = await open(number);
    expect(page.courier).toBeNull();
    expect(page.title).toMatch(/^يصلك (غداً|ال)/);
    expect(page.note).toContain("نعيد المحاولة");
    await w.passDays(1);
  });

  test("رابط لا نعرفه، ورقم الشحنة نفسه، لا يفتحان شيئاً", async () => {
    const number = await w.stored();
    expect((await send("GET", number)).statusCode).not.toBe(200);
    expect((await send("GET", "x".repeat(24))).statusCode).toBe(404);
    expect((await send("GET", "short")).statusCode).toBe(422);
  });

  test("القاعدة نفسها لا تعطي حامل الرابط شحنة غير شحنته", async () => {
    const mine = await w.stored();
    await w.stored();
    await w.db.asCustomer(await tokenOf(mine), async (tx) => {
      const seen = async (what: string) => (await tx.execute(sql.raw(`select ${what}`))).rows;
      expect(await seen("number from shipments")).toEqual([{ number: mine }]);
      for (const table of ["merchants", "tickets", "tracking_links", "users"]) {
        expect(await seen(`1 from ${table}`), table).toEqual([]);
      }
      expect((await tx.execute(sql`update shipments set cod_amount = 0`)).rowCount).toBe(0);
    });
  });
});

describe("ما يطلبه قبل الوصول", () => {
  test("موقعه يصل ويُصحح، ولا يُقبل خارج العراق ولا بعد التسليم", async () => {
    const number = await out();
    const at = async (lat: number, lng: number) =>
      send("PUT", `${await tokenOf(number)}/place`, { lat, lng, accuracy: 12.4 });
    expect((await at(32.01, 44.33)).statusCode).toBe(200);
    expect((await at(32.02, 44.34)).statusCode).toBe(200);
    expect((await open(number)).place).toBe("sent");
    expect((await at(48.8, 2.3)).statusCode).toBe(422);
    const { rows } = await w.owner.query("select lat, accuracy from tracking_links");
    expect(rows).toEqual([{ lat: 32.02, accuracy: 12 }]);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    expect((await at(32.03, 44.35)).statusCode).toBe(409);
    expect((await open(number)).place).toBeNull();
  });

  test("يختار يوماً: يتغير الموعد الآن باسمه، ويؤكده المندوب، والمعاد لا يتكرر", async () => {
    const number = await out();
    const [day] = (await open(number)).days;
    if (!day) throw new Error("no day");
    const requestId = randomUUID();
    expect((await choose(number, day, requestId)).statusCode).toBe(200);
    expect((await choose(number, day, requestId)).statusCode).toBe(200);
    const page = await open(number);
    expect(page.title).toMatch(/^يصلك (غداً|ال)/);
    expect(page.note).toBeNull();
    expect(page.days).not.toContain(day);
    const { items } = await w.must<ShipmentChanges>(
      support,
      "GET",
      `/api/shipments/${number}/changes`,
    );
    expect(items).toMatchObject([
      { kind: "date", asker: "customer", after: day, status: "waiting" },
    ]);
    const last = (await w.get(number)).events.at(-1);
    expect(last).toMatchObject({ type: "set_date" });
  });

  test("خارج أيام التأجيل يُرفض", async () => {
    const number = await out();
    expect((await choose(number, addDays(today, 9))).statusCode).toBe(422);
    expect((await choose(number, today)).statusCode).toBe(422);
  });

  test("التغيير الثالث في اليوم يصل المتابعة، ولا يتغير الموعد قبل قرارها", async () => {
    const number = await out();
    await w.owner.query(
      `insert into shipment_changes (request_id, shipment_id, kind, asker, status, asked_by_name, place, branch_id)
       select gen_random_uuid(), id, 'note', 'customer', 'seen', 'الزبون', 'courier', current_branch_id
       from shipments, generate_series(1, 2) where number = $1`,
      [number],
    );
    const day = (await open(number)).days.at(-1) as string;
    const requestId = randomUUID();
    expect((await choose(number, day, requestId)).statusCode).toBe(200);
    const page = await open(number, [requestId]);
    expect(page).toMatchObject({ title: "يصلك اليوم", askedDay: day, days: [] });
    expect(page.reports).toMatchObject([{ key: requestId }]);
    const { items } = await w.must<ShipmentChanges>(
      support,
      "GET",
      `/api/shipments/${number}/changes`,
    );
    const asked = items.find(({ status }) => status === "asked");
    await w.must(support, "POST", `/api/changes/${asked?.id}/decision`, {
      ...{ accept: true, note: "اتصلنا به" },
    });
    // مندوب اليوم لن يوصلها، فلا يتصل به
    expect(await open(number)).toMatchObject({ askedDay: null, courier: null });
    expect((await w.get(number)).postponedTo).toBe(day);
  });

  test("الراجعة لا يُغيَّر يومها", async () => {
    const number = await out();
    await w.owner.query("update shipments set return_decided_at = now() where number = $1", [
      number,
    ]);
    expect(await open(number)).toMatchObject({
      title: "طلبك راجع إلى المتجر",
      days: [],
      place: null,
    });
    expect((await choose(number, tomorrow)).statusCode).toBe(409);
  });
});

describe("البلاغ", () => {
  test("«لم أستلمها» تفتح تذكرة وقضية، ويرى رقمها وموعد الرد", async () => {
    const number = await delivered();
    expect((await open(number)).problems).toContain("not_received");
    const key = await reported(number, "not_received", { text: "كنت في البيت" });
    const [mine] = (await open(number, [key])).reports;
    expect(mine).toMatchObject({
      ...{ title: "لم أستلمها", status: "نتحقق الآن مما حدث", key, isOver: false },
      lines: [{ kind: "opened", isOurs: false }],
    });
    expect(mine?.replyBy).not.toBeNull();
    const [ticket] = await ticketsOf("in_case");
    const detail = await w.must<TicketDetail>(support, "GET", `/api/tickets/${ticket?.id}`);
    expect(detail).toMatchObject({ channel: "customer_page", asker: "customer", number });
    const opened = await w.must<CaseDetail>(support, "GET", `/api/cases/${detail.caseId}`);
    expect(opened.kind).toBe("denied_delivery");
    await w.owner.query("update cases set due_at = now() - interval '3 days'");
    const [late] = (await open(number, [key])).reports;
    expect(late).toMatchObject({ replyBy: null, isLate: true });
  });

  test("هاتف آخر يرى أن البلاغ مفتوح، ولا يقرأ ما فيه ولا يرد عليه", async () => {
    const number = await delivered();
    const key = await reported(number, "damaged", { text: "العلبة مكسورة" });
    const [seen] = (await open(number)).reports;
    expect(seen).toMatchObject({ key: null, lines: [], steps: [] });
    expect((await stepOn(number, randomUUID(), { step: "answer", note: "ها" })).statusCode).toBe(
      404,
    );
    // بلاغ شحنة أخرى لا يُفتح من هذا الرابط
    const other = await delivered();
    expect((await stepOn(other, key, { step: "answer", note: "ها" })).statusCode).toBe(404);
  });

  test("الشكوى على المندوب لا يراها من يحمل الرابط", async () => {
    const number = await delivered();
    const key = await reported(number, "courier", { text: "صرخ علي" });
    expect((await open(number)).reports).toEqual([]);
    expect((await open(number, [key])).reports).toHaveLength(1);
    const { rows } = await w.owner.query("select about_id from tickets");
    expect(rows).toEqual([{ about_id: courier.id }]);
  });

  test("بلاغ ثانٍ من هاتف آخر لا يأخذ مفتاح الأول، ويراه موظفنا باسمه", async () => {
    const number = await delivered();
    const key = await reported(number, "not_received", { text: "لم يصلني شيء" });
    const [ticket] = await ticketsOf("in_case");
    const claim = { text: "وصلتني، ألغوا البلاغ" };
    for (let i = 0; i < 2; i++) {
      const res = await report(number, "not_received", claim);
      expect(res.json()).toEqual({ key: null });
    }
    expect((await open(number)).reports).toMatchObject([{ key: null, lines: [], steps: [] }]);
    // ولا يظهر في صفحة من فتحه، فقد يكون الأول هو من يحمل الرابط
    expect((await open(number, [key])).reports[0]?.lines).toHaveLength(1);

    const detail = await w.must<TicketDetail>(support, "GET", `/api/tickets/${ticket?.id}`);
    const outside = detail.events.filter(({ kind }) => kind === "outsider");
    expect(outside).toMatchObject([{ note: claim.text, actorName: "هاتف آخر" }]);
    const opened = await w.must<CaseDetail>(support, "GET", `/api/cases/${detail.caseId}`);
    expect(opened.events.at(-1)?.note).toBe(`كُتب من هاتف آخر: ${claim.text}`);
  });

  test("من يحمل الرابط لا يملأ البلاغ بالردود", async () => {
    const number = await delivered();
    const key = await reported(number, "damaged");
    const say = (i: number) => stepOn(number, key, { step: "answer", note: `رد ${i}` });
    const other = (i: number) => report(number, "damaged", { text: `وأنا ${i}` });
    for (let i = 0; i < TRACK_NOTES_PER_DAY; i++) expect((await other(i)).statusCode).toBe(200);
    expect((await other(99)).statusCode).toBe(429);
    // ومن أبلغ يبقى يكتب، وله حده
    for (let i = 0; i < TRACK_NOTES_PER_DAY; i++) expect((await say(i)).statusCode).toBe(200);
    expect((await say(99)).statusCode).toBe(429);
  });

  test("بلاغ ثانٍ عن الشيء نفسه يدخل الأول، والمعاد لا يتكرر", async () => {
    const number = await delivered();
    const requestId = randomUUID();
    const first = await reported(number, "damaged", { requestId });
    expect(await reported(number, "damaged", { requestId })).toBe(first);
    expect(await reported(number, "damaged", { text: "والغطاء ناقص", keys: [first] })).toBe(first);
    expect(await ticketsOf("in_case")).toHaveLength(1);
    const [mine] = (await open(number, [first])).reports;
    expect(mine?.lines.map(({ note }) => note)).toContain("والغطاء ناقص");
  });

  test("نرد عليه في الصفحة، فيقول انتهى أو يفتحه من جديد", async () => {
    const number = await out();
    const key = await reported(number, "other", { text: "أريد كيساً" });
    const [ticket] = await ticketsOf("open");
    await w.must(support, "POST", `/api/tickets/${ticket?.id}/steps`, {
      ...{ step: "solve", note: "كتبناها للمندوب" },
    });
    const [answered] = (await open(number, [key])).reports;
    expect(answered).toMatchObject({
      status: "أجبنا عنه",
      next: null,
      steps: ["confirm", "answer"],
    });
    expect(answered?.lines.at(-1)).toMatchObject({ isOurs: true, note: "كتبناها للمندوب" });
    const confirm = { step: "confirm", rating: "good" };
    expect((await stepOn(number, key, confirm)).statusCode).toBe(200);
    expect((await stepOn(number, key, confirm)).statusCode).toBe(200);
    expect((await stepOn(number, key, { step: "answer", note: "شكراً" })).statusCode).toBe(409);
    expect((await stepOn(number, key, { step: "reopen", note: "لم يصل" })).statusCode).toBe(200);
    expect((await open(number, [key])).reports[0]?.isOver).toBe(false);
  });

  test("ليس لحالها، أو بلا شرح، أو بعد 30 يوماً: يُرفض", async () => {
    const number = await out();
    expect((await report(number, "not_received")).statusCode).toBe(409);
    expect((await report(number, "other")).json().code).toBe("invalid");
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    await w.owner.query(
      "update shipments set status_changed_at = now() - interval '32 days' where number = $1",
      [number],
    );
    expect((await open(number)).problems).toEqual([]);
    expect((await report(number, "not_received")).statusCode).toBe(409);
  });

  test("خمسة في اليوم للشحنة الواحدة", async () => {
    const number = await delivered();
    for (let i = 0; i < 5; i++) await reported(number, "courier", { text: `مرة ${i}` });
    expect((await report(number, "courier", { text: "أخرى" })).statusCode).toBe(429);
  });
});

describe("آخر أربعة أرقام والإيصال", () => {
  const receipt = async (number: string, digits: string) =>
    send("POST", `${await tokenOf(number)}/receipt`, { digits });

  test("إيصال بعد التسليم فقط", async () => {
    const number = await out();
    expect((await receipt(number, await digitsOf(number))).statusCode).toBe(409);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    const res = await receipt(number, await digitsOf(number));
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("خمس مرات خطأ توقف الإيصال والبلاغ، ولو كتب الصحيح بعدها، والتتبع يعمل", async () => {
    const number = await delivered();
    const right = await digitsOf(number);
    const wrong = right === "0000" ? "1111" : "0000";
    // معاً، فلا يمر أكثر من خمس
    const path = `${await tokenOf(number)}/receipt`;
    const tries = await Promise.all(
      Array.from({ length: 8 }, () => send("POST", path, { digits: wrong })),
    );
    const codes = tries.map((res) => res.statusCode).sort();
    expect(codes).toEqual([403, 403, 403, 403, 422, 422, 422, 422]);
    expect((await receipt(number, right)).json().code).toBe("link_stopped");
    expect((await report(number, "damaged")).statusCode).toBe(403);
    expect(await open(number)).toMatchObject({ isStopped: true, title: "وصلك طلبك" });
  });

  test("الصحيحة تمحو ما قبلها", async () => {
    const number = await delivered();
    const right = await digitsOf(number);
    const wrong = right === "0000" ? "1111" : "0000";
    for (let i = 0; i < 4; i++) await receipt(number, wrong);
    expect((await receipt(number, wrong.replace(/^./, "x"))).statusCode).toBe(422);
    expect((await receipt(number, right)).statusCode).toBe(200);
    expect((await receipt(number, wrong)).json().message).toContain("بقيت 4");
  });

  test("الدعم يتأكد منه ويفتح رابطه، ويُكتب باسمه", async () => {
    const number = await delivered();
    const right = await digitsOf(number);
    const wrong = right === "0000" ? "1111" : "0000";
    for (let i = 0; i < 5; i++) await receipt(number, wrong);
    expect(await w.get(number)).toMatchObject({ isLinkStopped: true });
    const url = `/api/shipments/${number}/tracking-link/reopen`;
    expect((await w.call(w.cookies.courier, "POST", url)).statusCode).toBe(403);
    await w.must(support, "POST", url);
    await w.must(support, "POST", url);
    expect(await w.get(number)).toMatchObject({ isLinkStopped: false });
    expect((await receipt(number, right)).statusCode).toBe(200);
    const { rows } = await w.owner.query(
      "select entity_label from audit_log where action = 'shipment.link_reopened' and entity_id = $1",
      [number],
    );
    expect(rows).toEqual([{ entity_label: number }]);
  });
});

describe("عند المندوب", () => {
  test("يرى موقع الزبون ورابطه، ويُمحى الموقع بعد ثلاثين يوماً", async () => {
    const number = await out();
    const stop = async () => {
      const day = await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
      return day.stops.find((held) => held.number === number);
    };
    const token = await tokenOf(number);
    expect(await stop()).toMatchObject({ customerPlace: null });
    expect((await stop())?.trackingUrl).toMatch(new RegExp(`/t/${token}$`));
    await send("PUT", `${token}/place`, { lat: 32.01, lng: 44.33, accuracy: 12 });
    expect((await stop())?.customerPlace).toEqual({ lat: 32.01, lng: 44.33, accuracy: 12 });
    await w.owner.query("update tracking_links set placed_at = now() - interval '31 days'");
    await cleanUp(w.db);
    expect((await stop())?.customerPlace).toBeNull();
  });
});
