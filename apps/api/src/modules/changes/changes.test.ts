import { randomUUID } from "node:crypto";
import {
  addDays,
  type ChangeKind,
  type ChangeList,
  type FollowUp,
  isoDayOf,
  type ShipmentChange,
  type ShipmentChanges,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let support: string;
let mosulSupport: string;
const today = isoDayOf(new Date());
const tomorrow = addDays(today, 1);

beforeAll(async () => {
  w = await createBranchWork();
  const add = async (branchId: number) =>
    w.signIn(await w.addPerson("support", "branch", { branchId }));
  support = await add(w.basra.id);
  mosulSupport = await add(w.mosul.id);
  await w.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
});
afterAll(() => w.close());

const read = (number: string, cookie = support) =>
  w.must<ShipmentChanges>(cookie, "GET", `/api/shipments/${number}/changes`);
const ask = (
  number: string,
  kind: ChangeKind,
  value: string | null,
  over: object = {},
  cookie = support,
) =>
  w.call(cookie, "POST", `/api/shipments/${number}/changes`, {
    requestId: randomUUID(),
    asker: "merchant",
    kind,
    value,
    reason: null,
    ...over,
  });
/** يطلبه، ويعيده كما صار */
const change = async (
  number: string,
  kind: ChangeKind,
  value: string | null,
  over: object = {},
): Promise<ShipmentChange> => {
  const res = await ask(number, kind, value, over);
  if (res.statusCode !== 200) throw new Error(res.body);
  return latest(number);
};
const latest = async (number: string, back = 0): Promise<ShipmentChange> => {
  const found = (await read(number)).items[back];
  if (!found) throw new Error(`no change on ${number}`);
  return found;
};
const answer = (
  cookie: string,
  id: number,
  trouble: string | null = null,
  note: string | null = null,
) => w.call(cookie, "POST", `/api/changes/${id}/answer`, { trouble, note });
const mustAnswer = async (...args: Parameters<typeof answer>) => {
  const res = await answer(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
};
/** مع المندوب، ووافق على قائمته */
const withCourier = async (over: object = {}): Promise<string> => {
  const number = await w.stored(over);
  await w.goOut(w.people.courier, number);
  await w.accept(w.people.courier);
  return number;
};
const tick = () => w.app.background.runNow("change_deadlines");
const expire = (id: number) =>
  w.owner.query("update shipment_changes set due_at = now() - interval '1 minute' where id = $1", [
    id,
  ]);
const ticketsOf = async (number: string) =>
  (
    await w.owner.query(
      `select t.* from tickets t join shipments s on s.id = t.shipment_id
       where s.number = $1 order by t.id`,
      [number],
    )
  ).rows;
const openCases = async (number: string) =>
  (
    await w.owner.query(
      `select c.kind from cases c join shipments s on s.id = c.shipment_id
       where s.number = $1 and c.closed_at is null`,
      [number],
    )
  ).rows;
const minutesTo = (iso: string | null) => (Date.parse(iso ?? "") - Date.now()) / 60_000;

describe("الشحنة في المخزن", () => {
  test("تُؤجل إلى الغد، ولا تخرج قبل أن يؤكد المخزن", async () => {
    const number = await w.stored();
    const asked = await change(number, "date", tomorrow);
    expect(asked).toMatchObject({ status: "waiting", place: "store", after: tomorrow });
    expect(minutesTo(asked.dueAt)).toBeGreaterThan(58);
    expect((await w.get(number)).postponedTo).toBe(tomorrow);

    const early = await w.goOut(w.people.courier, number);
    expect(early).toMatchObject({ ok: false, reason: "change_waiting" });

    await mustAnswer(w.cookies.store, asked.id);
    expect(await latest(number)).toMatchObject({ status: "seen", dueAt: null, mayAnswer: null });
    expect((await answer(w.cookies.store, asked.id)).statusCode).toBe(409);
    // زال المانع، وبقي أن موعدها غداً
    expect((await w.goOut(w.people.courier, number)).reason).toBe("before_its_date");
  });

  test("الطلب المكرر لا يُسجل مرتين، والقيمة نفسها ليست تغييراً", async () => {
    const number = await w.stored();
    const requestId = randomUUID();
    await change(number, "note", "اتصل قبل الوصول", { requestId });
    await change(number, "note", "اتصل قبل الوصول", { requestId });
    expect((await read(number)).items).toHaveLength(1);
    expect((await ask(number, "note", "اتصل قبل الوصول")).json().fields.value).toBeDefined();
    expect((await ask(number, "address", "قرب", { requestId })).json().code).toBe("request_reused");
  });

  test("تغيير أحدث للشيء نفسه يحل محل ما لم يُؤكد", async () => {
    const number = await w.stored();
    await change(number, "address", "خلف المدرسة");
    await change(number, "address", "خلف المدرسة، باب أسود");
    expect((await latest(number)).status).toBe("waiting");
    expect((await latest(number, 1)).status).toBe("replaced");
    expect((await w.get(number)).address).toBe("خلف المدرسة، باب أسود");
  });

  test("وُجدت تالفة: تُفتح قضيتها ولا تخرج", async () => {
    const number = await w.stored();
    const asked = await change(number, "address", "عنوان آخر");
    expect((await answer(w.cookies.store, asked.id, "at_customer")).json().fields.trouble).toBe(
      "هذا السبب ليس لمن بيده الشحنة الآن",
    );
    await mustAnswer(w.cookies.store, asked.id, "damaged");
    expect(await openCases(number)).toEqual([{ kind: "damaged" }]);
    expect((await w.goOut(w.people.courier, number)).reason).toBe("change_stuck");
    expect((await ask(number, "note", "شيء")).json().code).toBe("change_not_allowed");
  });

  test("يحتاج سؤال التاجر: تصل الدعم، ولا يمنعها التغيير بعد أن يجيب", async () => {
    const number = await w.stored();
    const asked = await change(number, "date", tomorrow);
    await mustAnswer(w.cookies.store, asked.id, "holiday");
    const [ticket] = await ticketsOf(number);
    expect(ticket).toMatchObject({ topic: "change", priority: "urgent", channel: "system" });
    expect((await answer(w.cookies.store, asked.id)).statusCode).toBe(403);
    expect((await answer(support, asked.id)).json().fields.note).toBeDefined();
    await mustAnswer(support, asked.id, null, "قال التاجر: الموعد صحيح، والمحل مفتوح");
    expect((await w.goOut(w.people.courier, number)).reason).toBe("before_its_date");
  });

  test("تجاوز المخزن ساعته: يراه مدير الفرع، ولا تُفتح تذكرة", async () => {
    const number = await w.stored();
    const asked = await change(number, "address", "قرب الصيدلية");
    await expire(asked.id);
    await tick();
    const alerts = await w.must<{ kind: string; first: { id: string }[] }[]>(
      w.cookies.manager,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    );
    const late = alerts.find(({ kind }) => kind === "late_changes");
    expect(late?.first.map(({ id }) => id)).toContain(number);
    expect((await latest(number)).isLate).toBe(true);
    expect(await ticketsOf(number)).toHaveLength(0);
  });
});

describe("الشحنة مع المندوب", () => {
  test("ليست مع المندوب: يُبحث عنها ولا تُحسب محاولة، ومن وجدها يؤكد التغيير", async () => {
    const number = await withCourier();
    const { attempts } = await w.get(number);
    const asked = await change(number, "address", "خلف المركز الصحي");
    await mustAnswer(w.cookies.courier, asked.id, "not_with_me");
    expect(await openCases(number)).toEqual([{ kind: "missing" }]);
    expect((await w.get(number)).attempts).toBe(attempts - 1);
    expect(await latest(number)).toMatchObject({ status: "waiting", dueAt: null, isLate: false });
    await tick();
    expect((await latest(number)).dueAt).toBeNull();
    expect(await ticketsOf(number)).toHaveLength(0);

    await w.mustAct(w.cookies.store, number, "back_to_warehouse");
    expect(await openCases(number)).toEqual([]);
    expect(await latest(number)).toMatchObject({
      ...{ status: "waiting", place: "store", trouble: null, mayAnswer: "call" },
    });
    await mustAnswer(w.cookies.store, asked.id);
    expect((await w.goOut(w.people.courier, number)).ok).toBe(true);
  });

  test("قالها المندوب للمتابعة في مكالمة، ثم وجدها وسلّمها", async () => {
    const number = await withCourier();
    const asked = await change(number, "address", "خلف المركز الصحي");
    await mustAnswer(support, asked.id, "not_with_me", "قال إنه لم يجدها في سيارته");
    expect(await openCases(number)).toEqual([{ kind: "missing" }]);
    await w.mustAct(w.cookies.courier, number, "deliver", { codAmount: 50_000 });
    expect(await openCases(number)).toEqual([]);
    expect((await latest(number)).status).toBe("dropped");
  });

  test("يؤكد خلال عشر دقائق، ولا يسجل نتيجتها قبل جوابه", async () => {
    const number = await withCourier();
    const asked = await change(number, "address", "قرب الجسر الثاني");
    expect(asked.place).toBe("courier");
    expect(minutesTo(asked.dueAt)).toBeGreaterThan(9);
    expect(minutesTo(asked.dueAt)).toBeLessThanOrEqual(10);
    const early = await w.act(w.cookies.courier, number, "deliver");
    expect(early.json().code).toBe("change_waiting");
    const failed = await w.act(w.cookies.courier, number, "fail_attempt", { reason: "refused" });
    expect(failed.json().code).toBe("change_waiting");
    expect((await answer(w.cookies.courier2, asked.id)).statusCode).toBe(403);
    await mustAnswer(w.cookies.courier, asked.id);
    await w.mustAct(w.cookies.courier, number, "deliver");
  });

  test("لا يجيب: تذكرة عاجلة واحدة، والمتابعة تسجل جوابه بعد مكالمة", async () => {
    const number = await withCourier();
    const asked = await change(number, "phone2", "07801112233");
    await expire(asked.id);
    await tick();
    await tick();
    const [ticket, another] = await ticketsOf(number);
    expect(another).toBeUndefined();
    expect(ticket).toMatchObject({ topic: "change", priority: "urgent", asker: "merchant" });
    expect(ticket.text).not.toContain("07801112233");
    await mustAnswer(support, asked.id, null, "اتصلت به، وسجل الرقم");
    expect((await latest(number)).status).toBe("seen");
  });

  test("الملاحظة لا تفتح تذكرة", async () => {
    const number = await withCourier();
    const asked = await change(number, "note", "اترك الطلب عند الحارس");
    await expire(asked.id);
    await tick();
    expect(await ticketsOf(number)).toHaveLength(0);
  });

  test("هو عند الزبون الآن: ترجع القيمة القديمة ويكمل", async () => {
    const number = await withCourier();
    const asked = await change(number, "address", "عنوان بعيد");
    await mustAnswer(w.cookies.courier, asked.id, "at_customer");
    expect((await latest(number)).status).toBe("kept_old");
    expect((await w.get(number)).address).toBe("قرب الجسر");
    await w.mustAct(w.cookies.courier, number, "deliver");
  });

  test("خارج طريقه: تتوقف الزيارة ولا تُحسب، ولا تخرج من المخزن قبل الجواب", async () => {
    const number = await withCourier();
    const asked = await change(number, "address", "حي بعيد");
    await mustAnswer(w.cookies.courier, asked.id, "off_route");
    expect((await w.get(number)).attempts).toBe(0);
    expect(await ticketsOf(number)).toHaveLength(1);
    await w.mustAct(w.cookies.store, number, "back_to_warehouse");
    expect((await w.goOut(w.people.courier, number)).reason).toBe("change_stuck");
    // تغيير جديد من التاجر هو الجواب
    await change(number, "address", "قرب الجسر، الدار الثانية");
    await mustAnswer(w.cookies.store, (await latest(number)).id);
    expect((await w.goOut(w.people.courier, number)).ok).toBe(true);
  });

  test("السؤال يتبع العهدة، والمهلة تبدأ عندما يبدأ يوم من استلمها", async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier2, number);
    const asked = await change(number, "address", "قرب الجامع");
    expect(asked).toMatchObject({ holderName: (await w.get(number)).holderName, dueAt: null });
    await w.accept(w.people.courier2);
    await tick();
    expect(minutesTo((await latest(number)).dueAt)).toBeGreaterThan(8);

    await w.mustAct(w.cookies.store, number, "hand_over", { courierId: w.people.courier.id });
    expect((await latest(number)).holderName).toBe((await w.get(number)).holderName);
    expect((await answer(w.cookies.courier2, asked.id)).statusCode).toBe(403);
    await mustAnswer(w.cookies.courier, asked.id);
  });

  test("سلّمها المدير إجبارياً قبل الجواب: يُلغى التغيير ويبقى التسليم", async () => {
    const number = await withCourier();
    await change(number, "address", "بعد التسليم");
    await w.mustAct(w.cookies.manager, number, "force_deliver", { note: "سُلّمت بلا إنترنت" });
    expect((await latest(number)).status).toBe("dropped");
  });

  test("العنوان الذي سألت عنه المتابعة وصل، فتنتهي مهمتها", async () => {
    const number = await withCourier();
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "address_problem" });
    const tasks = async () =>
      (await w.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups")).items.filter(
        (task) => task.number === number,
      );
    expect(await tasks()).toHaveLength(1);
    await change(number, "address", "شارع الكورنيش، عمارة 4");
    expect(await tasks()).toHaveLength(0);
  });
});

describe("ما يحتاج قراراً", () => {
  test("إلغاء قبل الاستلام يُنفذ وينتهي، وبعده تعود راجعة بقرار مكتوب", async () => {
    const fresh = await w.create();
    expect((await ask(fresh, "cancel", null)).json().fields.reason).toBeDefined();
    const reason = { reason: "الزبون غيّر رأيه" };
    // ما زالت عند تاجر النجف، ففرعه أو الإدارة يلغيها
    expect((await ask(fresh, "cancel", null, reason)).json().code).toBe("other_branch");
    expect((await ask(fresh, "cancel", null, reason, w.cookies.admin)).statusCode).toBe(200);
    const done = await latest(fresh);
    expect(done).toMatchObject({ status: "done", dueAt: null });
    expect((await w.get(fresh)).status).toBe("cancelled");

    const stored = await w.stored();
    await change(stored, "cancel", null, { reason: "التاجر يريدها راجعة" });
    expect((await w.get(stored)).direction).toBe("return");
    expect((await latest(stored)).status).toBe("waiting");
  });

  test("المدفوعة مسبقاً تحتاج من اتصل بالرقم المثبت", async () => {
    const number = await w.stored({ codAmount: 0, declaredValue: 80_000 });
    const refused = await ask(number, "address", "عنوان جديد");
    expect(refused.json().fields.reason).toContain("الرقم المثبت");
    const asked = await change(number, "address", "عنوان جديد", {
      reason: "اتصلت بالرقم المثبت وأكد",
    });
    expect(asked.status).toBe("waiting");
  });

  test("موعد قاله الزبون للمندوب لا يغيره التاجر وحده", async () => {
    const number = await withCourier();
    await w.mustAct(w.cookies.courier, number, "postpone", { postponedTo: addDays(today, 2) });
    const { options } = await read(number);
    expect(options.find(({ kind }) => kind === "date")).toMatchObject({ allow: "decision" });
    expect((await ask(number, "date", tomorrow)).json().fields.reason).toContain("الزبون");
  });
});

describe("من يرى ومن يطلب", () => {
  test("فرع لا علاقة له بها لا يراها ولا يغيرها، والمخزن لا يطلب", async () => {
    const number = await w.stored();
    const asked = await change(number, "phone", "07809998877");
    const url = `/api/shipments/${number}/changes`;
    expect((await w.call(mosulSupport, "GET", url)).statusCode).toBe(404);
    expect((await answer(mosulSupport, asked.id, null, "شيء")).statusCode).toBe(404);
    const body = { requestId: randomUUID(), asker: "merchant", kind: "note", value: "x" };
    expect((await w.call(w.cookies.store, "POST", url, { ...body, reason: null })).statusCode).toBe(
      403,
    );
    expect((await read(number, w.cookies.store)).options).toEqual([]);
    expect(asked.after).toBe("0780•••8877");
  });

  test("القائمة: ما ينتظر في فرعي، والأقدم أولاً", async () => {
    const list = await w.must<ChangeList>(w.cookies.store, "GET", "/api/changes");
    expect(list.items.length).toBeGreaterThan(1);
    expect(list.items.every(({ status }) => status === "waiting")).toBe(true);
    const ids = list.items.map(({ id }) => id);
    expect(ids).toEqual(ids.toSorted((a, b) => a - b));
    const stuck = await w.must<ChangeList>(support, "GET", "/api/changes?view=stuck");
    expect(stuck.items.every(({ status }) => status === "stuck")).toBe(true);
    expect((await w.must<ChangeList>(mosulSupport, "GET", "/api/changes")).items).toEqual([]);
  });
});
