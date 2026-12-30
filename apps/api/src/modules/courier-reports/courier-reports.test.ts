import { randomUUID } from "node:crypto";
import type {
  BranchAlert,
  CaseDetail,
  CourierAppDay,
  CourierReport,
  OwnReport,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { deliverAndCount, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;
beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
});
beforeEach(async () => {
  await w.owner.query("delete from courier_reports");
  await resetMoney(w);
});
afterAll(() => w.close());

const nameOf = ({ phone }: Person) => `courier ${phone}`;
const now = () => new Date().toISOString();
const bodyOf = (kind: string, about: object = {}) => ({
  ...{ requestId: randomUUID(), kind, at: now(), sentAt: now() },
  ...about,
});
const send = (body: object, cookie = w.cookies.courier) =>
  w.must<OwnReport>(cookie, "POST", "/api/courier-app/reports", body);
const waiting = (cookie = w.cookies.manager) =>
  w.must<CourierReport[]>(cookie, "GET", `/api/courier-reports?branchId=${w.basra.id}`);
const answer = (id: number, cookie = w.cookies.manager) =>
  w.call(cookie, "POST", `/api/courier-reports/${id}/answer`, { answer: "أنا قادم إليك" });
const caseOf = ({ caseId }: OwnReport) =>
  w.must<CaseDetail>(w.cookies.manager, "GET", `/api/cases/${caseId}`);
const myDay = () => w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
const alerts = async () =>
  (
    await w.must<BranchAlert[]>(
      w.cookies.manager,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    )
  ).find(({ kind }) => kind === "courier_reports");

describe("حادث أو خطر", () => {
  test("يفتح قضيته فوراً، والموقع يلحقه، ويبقى أمام الفرع حتى يرد", async () => {
    const body = bodyOf("danger");
    const sent = await send(body);
    expect(sent).toMatchObject({ hasLocation: false, answer: null });
    expect(await caseOf(sent)).toMatchObject({
      kind: "courier_in_danger",
      heldByName: nameOf(courier),
    });
    // وصل موقعه بعده، ثم أعاد هاتفه الإرسال بموقع آخر
    expect(await send({ ...body, lat: 30.5, lng: 47.8 })).toMatchObject({ hasLocation: true });
    await send({ ...body, lat: 1, lng: 1 });
    const [report, more] = await waiting();
    expect(more).toBeUndefined();
    expect(report).toMatchObject({ lat: 30.5, lng: 47.8, courierPhone: courier.phone });
    expect(await alerts()).toMatchObject({
      count: 1,
      first: [{ label: `${nameOf(courier)}: حادث أو خطر عليّ` }],
    });

    expect((await answer(report?.id ?? 0)).statusCode).toBe(200);
    expect(await waiting()).toEqual([]);
    expect(await alerts()).toBeUndefined();
    expect((await answer(report?.id ?? 0)).statusCode).toBe(404);
    expect((await caseOf(sent)).events.at(-1)).toMatchObject({ note: "رد عليه: أنا قادم إليك" });
  });

  test("يقرأ الرد في هاتفه. والثاني في يومه يُكتب في القضية نفسها", async () => {
    const first = await send(bodyOf("vehicle"));
    const second = await send(bodyOf("vehicle"));
    expect(second.caseId).toBe(first.caseId);
    expect((await myDay()).reports).toHaveLength(2);
    const [report] = await waiting();
    await answer(report?.id ?? 0);
    const told = await w.must<CourierReport[]>(
      w.cookies.manager,
      "GET",
      `/api/courier-reports?caseId=${first.caseId}`,
    );
    expect(told.map((one) => one.answer)).toEqual(["أنا قادم إليك", null]);
  });

  test("سُجل بلا إنترنت: وقته من ساعة الهاتف نفسها، ولو كانت خطأ", async () => {
    const at = "2020-01-01T10:00:00.000Z";
    const sentAt = "2020-01-01T10:30:00.000Z";
    const { at: happened } = await send({ ...bodyOf("danger"), at, sentAt });
    const minutes = (Date.now() - Date.parse(happened)) / 60_000;
    expect(Math.round(minutes)).toBe(30);
  });
});

describe("شحنة مفقودة", () => {
  test("تصير قيد البحث، ولا تُفتح لها قضيتان", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    const sent = await send(bodyOf("lost", { number }));
    expect(await caseOf(sent)).toMatchObject({ kind: "missing", number });
    expect((await myDay()).missing).toMatchObject([{ number }]);
    expect(await send(bodyOf("lost", { number }))).toMatchObject({ caseId: sent.caseId });
    expect(await waiting()).toEqual([]);
  });

  test("سُلّمت قبل أن يصل البلاغ، أو ليست في فرعه: يبقى أمام المشرف بلا قضية", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    expect(await send(bodyOf("lost", { number }))).toMatchObject({ caseId: null });
    expect(await send(bodyOf("lost", { number: "9999999999" }))).toMatchObject({ caseId: null });
    expect((await waiting()).map((one) => one.number)).toEqual([number, "9999999999"]);
  });
});

describe("نقد مفقود", () => {
  test("قضية بالمبلغ التقريبي، وتنتقل إلى قضية النقص عندما يُعدّ ناقصاً", async () => {
    const sent = await send(bodyOf("cash", { amount: 40_000, place: "سوق العشار" }));
    expect(await caseOf(sent)).toMatchObject({ kind: "cash_lost", value: 40_000 });
    expect((await caseOf(sent)).events[0]?.note).toContain("سوق العشار");
    await send(bodyOf("cash", { amount: 10_000 }));
    expect(await caseOf(sent)).toMatchObject({ value: 50_000 });
    expect(await waiting()).toEqual([]);

    await deliverAndCount(w, courier, 20_000);
    expect(await caseOf(sent)).toMatchObject({ stage: "closed", outcome: "counted_short" });
    const { rows } = await w.owner.query<{ kind: string }>(
      "select kind from cases where closed_at is null and held_by_id = $1",
      [courier.id],
    );
    expect(rows).toEqual([{ kind: "cash_shortage" }]);
  });

  test("وجد النقد وسلّمه كاملاً: تُغلق وحدها", async () => {
    const sent = await send(bodyOf("cash", { amount: 40_000 }));
    await deliverAndCount(w, courier, 0);
    expect(await caseOf(sent)).toMatchObject({ stage: "closed", outcome: "cash_found" });
  });

  test("المبلغ مطلوب، والشحنة مطلوبة للمفقودة، والموقع رقمان", async () => {
    for (const body of [bodyOf("cash"), bodyOf("lost"), bodyOf("danger", { lat: 30 })]) {
      const { statusCode } = await w.call(
        w.cookies.courier,
        "POST",
        "/api/courier-app/reports",
        body,
      );
      expect(statusCode).toBe(422);
    }
  });
});

test("من يرد: مشرف فرعه ومديره فقط، ولا يرد أحد على بلاغه هو", async () => {
  await send(bodyOf("danger"));
  const [report] = await waiting();
  expect((await answer(report?.id ?? 0, w.cookies.mosulManager)).statusCode).toBe(404);
  expect((await answer(report?.id ?? 0, w.cookies.courier)).statusCode).toBe(403);
  expect((await answer(report?.id ?? 0, w.cookies.store)).statusCode).toBe(403);
  expect(await waiting(w.cookies.mosulManager)).toEqual([]);
});

test("ساعة هاتف في سنة 9999 تُرفض بسببها، ولا تكسر شيئاً", async () => {
  const body = { ...bodyOf("danger"), sentAt: "9999-12-31T00:00:00Z" };
  const answered = await w.call(w.cookies.courier, "POST", "/api/courier-app/reports", body);
  expect(answered.statusCode).toBe(422);
});

const userId = async (cookie: string) =>
  (await w.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me")).user.id;

test("القراءة والرد لحساب الموظف الحالي فقط، وحصر البلاغ في فرعه حتى عند طلبه برقم القضية", async () => {
  const sent = await send(bodyOf("danger", { lat: 30.5, lng: 47.8 }));
  const managerId = await userId(w.cookies.manager);
  const read = (expectedUserId: string, cookie = w.cookies.manager) =>
    w.app.inject({
      method: "GET",
      url: `/api/courier-reports?caseId=${sent.caseId}`,
      headers: { "x-expected-user-id": expectedUserId },
      cookies: { dahab_session: cookie },
    });
  const valid = await read(managerId);
  expect(valid.statusCode).toBe(200);
  expect(valid.headers["cache-control"]).toContain("no-store");
  expect(valid.json()).toMatchObject([{ courierPhone: courier.phone, lat: 30.5, lng: 47.8 }]);
  const outside = await read(await userId(w.cookies.mosulManager), w.cookies.mosulManager);
  expect(outside.json()).toEqual([]);
  const [report] = await waiting();
  const reply = (expectedUserId: string) =>
    w.call(w.cookies.supervisor, "POST", `/api/courier-reports/${report?.id}/answer`, {
      answer: "المشرف في الطريق",
      expectedUserId,
    });
  const before = (await caseOf(sent)).events;
  for (const stale of [await read(managerId, w.cookies.supervisor), await reply(managerId)]) {
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "work_changed" });
    expect(stale.body).not.toContain(courier.phone);
    expect(stale.body).not.toContain("30.5");
  }
  expect((await read("bad")).statusCode).toBe(422);
  expect((await reply("bad")).statusCode).toBe(422);
  expect((await caseOf(sent)).events).toEqual(before);
  expect(await waiting()).toMatchObject([{ answer: null }]);
});

test("ردّان متزامنان من المشرف والمدير يكتبان جواباً واحداً في هاتف المندوب والقضية والتدقيق", async () => {
  await w.goOut(courier, await w.stored());
  const sent = await send(bodyOf("vehicle"));
  const [report] = await waiting();
  const path = `/api/courier-reports/${report?.id}/answer`;
  const cookies = [w.cookies.manager, w.cookies.supervisor];
  const ids = await Promise.all(cookies.map(userId));
  const messages = ["فريق الصيانة في الطريق", "ستصلك مركبة بديلة"];
  const results = await Promise.all(
    cookies.map((cookie, i) =>
      w.call(cookie, "POST", path, { answer: messages[i], expectedUserId: ids[i] }),
    ),
  );
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 404]);
  const winner = results.findIndex((r) => r.statusCode === 200);
  expect(await waiting()).toEqual([]);
  expect((await myDay()).reports).toMatchObject([{ answer: messages[winner] }]);
  const notes = (await caseOf(sent)).events.filter((e) => e.kind === "note");
  expect(notes).toMatchObject([{ note: `رد عليه: ${messages[winner]}` }]);
  const { rows } = await w.owner.query(
    "select after from audit_log where action='courier.report_answered' and entity_id=$1 and after->>'answer'=any($2::text[])",
    [courier.id, messages],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].after.answer).toBe(messages[winner]);
  expect(rows[0].after).not.toHaveProperty("expectedUserId");
});

test("الرد يطابق ما ينتظر فقط، ولا يُكتب بعد إغلاق القضية", async () => {
  const cash = await send(bodyOf("cash", { amount: 30_000 }));
  const records = await w.must<CourierReport[]>(
    w.cookies.manager,
    "GET",
    `/api/courier-reports?caseId=${cash.caseId}`,
  );
  expect((await answer(records[0]?.id ?? 0)).statusCode).toBe(404);
  const danger = await send(bodyOf("danger"));
  const [active] = await waiting();
  await w.owner.query(
    "update cases set closed_at=now(),stage='closed',outcome='solved' where id=$1",
    [danger.caseId],
  );
  expect((await answer(active?.id ?? 0)).statusCode).toBe(404);
  expect(await waiting()).toEqual([]);
  await send(bodyOf("lost", { number: "9999999999" }));
  const [withoutCase] = await waiting();
  expect(withoutCase?.caseId).toBeNull();
  expect((await answer(withoutCase?.id ?? 0)).statusCode).toBe(200);
});

test("بلاغ الخطر الأحدث يسبق مئة بلاغ قديم قبل تطبيق حدّ القائمة", async () => {
  await w.owner.query(
    `insert into courier_reports(request_id,kind,courier_id,courier_name,branch_id,number,happened_at)
      select gen_random_uuid(),'lost',$1,$2,$3,seq::text,now() from generate_series(1,100) as series(seq) order by series.seq`,
    [courier.id, nameOf(courier), w.basra.id],
  );
  const urgent = await send(bodyOf("danger"));
  const queue = await waiting();
  expect(queue).toHaveLength(100);
  expect(queue[0]).toMatchObject({ kind: "danger", caseId: urgent.caseId });
  expect(queue[1]?.number).toBe("1");
  expect(queue.at(-1)?.number).toBe("99");
});

test("رد جديد لبلاغ قديم يصل بلا يوم مفتوح وينتهي بعد 24 ساعة من الرد نفسه", async () => {
  const old = await send(bodyOf("vehicle"));
  await w.owner.query(
    "update courier_reports set happened_at=now()-interval '4 days',received_at=now()-interval '3 days' where request_id=$1",
    [old.requestId],
  );
  const [report] = await waiting();
  expect((await answer(report?.id ?? 0)).statusCode).toBe(200);
  const beforeWork = await myDay();
  expect(beforeWork.state).toBe("not_started");
  expect(beforeWork.reports).toMatchObject([{ requestId: old.requestId, answer: "أنا قادم إليك" }]);
  const other = await w.must<CourierAppDay>(w.cookies.courier2, "GET", "/api/courier-app/day");
  expect(other.reports).toEqual([]);
  const waitingAgain = await send(bodyOf("vehicle"));
  await w.owner.query(
    "update courier_reports set received_at=now()-interval '2 days' where request_id=$1",
    [waitingAgain.requestId],
  );
  await w.owner.query(
    "update courier_reports set answered_at=now()-interval '23 hours' where request_id=$1",
    [old.requestId],
  );
  expect((await myDay()).reports.map((row) => row.requestId)).toEqual([
    old.requestId,
    waitingAgain.requestId,
  ]);
  await w.owner.query(
    "update courier_reports set answered_at=now()-interval '25 hours' where request_id=$1",
    [old.requestId],
  );
  expect((await myDay()).reports).toMatchObject([
    { requestId: waitingAgain.requestId, answer: null },
  ]);
});

test("بلاغات اليوم والردود والانتظار تخص فرع المندوب الحالي وحده", async () => {
  await w.goOut(courier, await w.stored());
  const replied = await send(bodyOf("vehicle"));
  const [active] = await waiting();
  expect((await answer(active?.id ?? 0)).statusCode).toBe(200);
  const pending = await send(bodyOf("danger"));
  const today = await send(bodyOf("cash", { amount: 15_000 }));
  const own = await myDay();
  expect(own.reports).toHaveLength(3);
  expect(own.reports.map((r) => r.requestId)).toEqual(
    expect.arrayContaining([replied.requestId, pending.requestId, today.requestId]),
  );
  // تمثيل سجل الفرع السابق بعد انتقال المندوب إلى فرع آخر.
  await w.owner.query("update courier_reports set branch_id=$1 where courier_id=$2", [
    w.najaf.id,
    courier.id,
  ]);
  expect((await myDay()).reports).toEqual([]);
});

test("الرد على بلاغ قديم لا تحجبه مئة بلاغ وصلت قبله", async () => {
  const sent = await send(bodyOf("danger"));
  const [danger] = await waiting();
  await w.owner.query(
    "update courier_reports set received_at=now()-interval '2 days' where request_id=$1",
    [sent.requestId],
  );
  await w.owner.query(
    `insert into courier_reports(request_id,kind,courier_id,courier_name,branch_id,number,happened_at,received_at)
    select gen_random_uuid(),'lost',$1,$2,$3,seq::text,now()-interval '2 hours',now()-interval '2 hours'
    from generate_series(1,100) as series(seq) order by series.seq`,
    [courier.id, nameOf(courier), w.basra.id],
  );
  expect((await answer(danger?.id ?? 0)).statusCode).toBe(200);
  const { reports } = await myDay();
  expect(reports).toHaveLength(100);
  expect(reports[0]).toMatchObject({ requestId: sent.requestId, answer: "أنا قادم إليك" });
  expect(reports[1]?.number).toBe("100");
});

test("إغلاق قضية الخطر أو التعطل يوقف انتظار الهاتف أثناء يومه ويحفظ الرد وبلاغ النقد", async () => {
  await w.goOut(courier, await w.stored());
  await w.accept(courier);
  const replied = await send(bodyOf("danger"));
  const [first] = await waiting();
  expect((await answer(first?.id ?? 0)).statusCode).toBe(200);
  const pending = await send(bodyOf("danger"));
  const vehicle = await send(bodyOf("vehicle"));
  const cash = await send(bodyOf("cash", { amount: 15_000 }));
  const before = await myDay();
  expect(before.state).toBe("working");
  expect(before.reports).toHaveLength(4);
  await w.owner.query(
    "update cases set closed_at=now(),stage='closed',outcome='solved' where id in ($1,$2)",
    [pending.caseId, vehicle.caseId],
  );
  expect(await waiting()).toEqual([]);
  const after = await myDay();
  expect(after.reports).toHaveLength(2);
  expect(after.reports).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ requestId: replied.requestId, answer: "أنا قادم إليك" }),
      expect.objectContaining({ requestId: cash.requestId, answer: null }),
    ]),
  );
});
