/** ما يُحسب على الزبون في درجته وما لا يُحسب، كما في جدول وثيقة العمليات */
import { randomUUID } from "node:crypto";
import type { CustomerLookup, CustomerScore } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let support: string;
let next = 0;
const newPhone = () => `0784${String(1_000_000 + next++)}`;

beforeAll(async () => {
  w = await createBranchWork();
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  await w.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  await w.must(w.cookies.admin, "PUT", "/api/modules/customers/switch", {
    ...{ branchId: null, enabled: true, isReady: true },
  });
});
beforeAll(() => w.owner.query("update customer_card_settings set shares_scores = true"));
afterAll(() => w.close());

const scoreOf = async (phone: string, merchantId = w.shop): Promise<CustomerScore | null> =>
  (
    await w.must<CustomerLookup>(w.cookies.admin, "POST", "/api/customer-lookups", {
      ...{ merchantId, phone },
    })
  ).score;
/** أعداد: استلم، ورفض، ولم يرد */
const countsOf = async (phone: string) => {
  const score = await scoreOf(phone);
  return [score?.received, score?.refused, score?.unreached];
};
const end = (number: string, status: string, monthsAgo = 0) =>
  w.owner.query(
    `update shipments set status = $2, status_changed_at = now() - make_interval(months => $3)
     where number = $1`,
    [number, status, monthsAgo],
  );
const received = async (recipientPhone: string, monthsAgo = 0) =>
  end(await w.create({ recipientPhone }), "delivered", monthsAgo);
const visited = async (recipientPhone: string, reason: string, over: object = {}) => {
  const number = await w.stored({ recipientPhone, ...over });
  await w.goOut(w.people.courier, number);
  await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason });
  return number;
};
const call = (number: string, result: string, party = "customer") =>
  w.must(support, "POST", `/api/shipments/${number}/calls`, {
    ...{ requestId: randomUUID(), party, result, postponedTo: null, phone: null, note: null },
  });
/** رفضها عند الباب، وأكدت المتابعة */
const refused = async (recipientPhone: string, monthsAgo = 0, over: object = {}) => {
  const number = await visited(recipientPhone, "refused", over);
  await call(number, "refused_on_arrival");
  await end(number, "returned", monthsAgo);
  return number;
};
const event = (number: string, type: string, daysAgo: number, over: object = {}) => {
  const { reason = null, details = null } = over as { reason?: string; details?: object };
  return w.owner.query(
    `insert into shipment_events (shipment_id, type, status, reason, details, at)
     select id, $2, status, $3, $4, now() - make_interval(days => $5) from shipments where number = $1`,
    [number, type, reason, details, daysAgo],
  );
};

describe("ما يُحسب", () => {
  test("استلم 5 حديثاً، ولم يستلم 1 حديثاً و2 أقدم من سنة: 71، متوسط", async () => {
    const phone = newPhone();
    for (let i = 0; i < 5; i++) await received(phone);
    await refused(phone);
    await refused(phone, 14);
    const silent = await visited(phone, "no_answer");
    await call(silent, "no_answer");
    await end(silent, "returned", 14);
    expect(await scoreOf(phone)).toEqual({
      ...{ received: 5, refused: 2, unreached: 1, grade: 71, level: "fair" },
    });
  });

  test("ما مضى عليه أكثر من 24 شهراً لا يُحسب، وما زال في الطريق كذلك", async () => {
    const phone = newPhone();
    await received(phone, 25);
    await w.stored({ recipientPhone: phone });
    expect(await scoreOf(phone)).toMatchObject({ received: 0, level: "none" });
    await received(phone);
    await received(phone, 13);
    expect(await scoreOf(phone)).toMatchObject({ received: 2, grade: null, level: "new" });
  });

  test("الأعداد من كل التجار، وإعداد واحد يحصرها بالتاجر نفسه", async () => {
    const phone = newPhone();
    await received(phone);
    await end(await w.create({ recipientPhone: phone, merchantId: w.shop2 }), "delivered");
    expect(await countsOf(phone)).toEqual([2, 0, 0]);
    await w.owner.query("update customer_card_settings set shares_scores = false");
    expect(await countsOf(phone)).toEqual([1, 0, 0]);
    await w.owner.query("update customer_card_settings set shares_scores = true");
  });
});

describe("ما لا يُحسب على الزبون", () => {
  test("ما كتبه المندوب وحده بلا مكالمة من المتابعة", async () => {
    const phone = newPhone();
    for (const reason of ["no_answer", "refused"]) {
      await end(await visited(phone, reason), "returned");
    }
    expect(await countsOf(phone)).toEqual([0, 0, 0]);
  });

  test("سبب منا أو من التاجر في أي زيارة يكفي، ولو رفض بعدها", async () => {
    const phone = newPhone();
    for (const reason of ["damaged_or_missing", "price_difference", "wrong_number"]) {
      const number = await visited(phone, reason);
      await event(number, "fail_attempt", 0, { reason: "refused" });
      await call(number, "refused_on_arrival");
      await end(number, "returned");
    }
    expect(await countsOf(phone)).toEqual([0, 0, 0]);
  });

  test("قال إنه لم يطلب، أو طلبها التاجر راجعة، أو هاتفه لا يعمل", async () => {
    const phone = newPhone();
    for (const [reason, result, party] of [
      ["refused", "never_ordered", "customer"],
      ["no_answer", "merchant_return", "merchant"],
      ["phone_off", "phone_off", "customer"],
    ] as const) {
      const number = await visited(phone, reason);
      await call(number, result, party);
      await end(number, "returned");
    }
    expect(await countsOf(phone)).toEqual([0, 0, 0]);
  });

  test("أول زيارة بعد الموعد المثبت تأخرت عنه: التأخير منا. والزيارة في يومه تُحسب", async () => {
    const phone = newPhone();
    const baghdadDay = (daysAgo: number) =>
      new Date(Date.now() + 3 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
    for (const promised of [3, 2]) {
      const number = await w.stored({ recipientPhone: phone });
      await w.owner.query(
        "update shipments set created_at = now() - interval '9 days' where number = $1",
        [number],
      );
      await event(number, "set_date", 5, { details: { postponedTo: baghdadDay(promised) } });
      await event(number, "fail_attempt", 2, { reason: "refused" });
      // زيارة ثانية بلا موعد جديد ليست متأخرة
      await event(number, "fail_attempt", 1, { reason: "refused" });
      await call(number, "refused_on_arrival");
      await end(number, "returned");
    }
    expect(await countsOf(phone)).toEqual([0, 1, 0]);
  });

  test("ثبت بعدها أن التعثر كاذب: يُحذف أثره فوراً", async () => {
    const phone = newPhone();
    const number = await refused(phone);
    expect(await countsOf(phone)).toEqual([0, 1, 0]);
    const close = (outcome: string) =>
      w.owner.query(
        `insert into cases (kind, shipment_id, branch_id, value, note, stage, closed_at, outcome)
         select 'false_failure', id, current_branch_id, 0, 'لم يصل إليه أحد', 'closed', now(), $2
         from shipments where number = $1`,
        [number, outcome],
      );
    await close("not_proven");
    expect(await countsOf(phone)).toEqual([0, 1, 0]);
    await close("solved");
    expect(await countsOf(phone)).toEqual([0, 0, 0]);
  });
});

test("استلم 1 ورفض 4 كلها عند تاجر واحد: يرى هو 20، ويرى غيره أن السجل لا يكفي", async () => {
  const phone = newPhone();
  await received(phone);
  for (let i = 0; i < 4; i++) await refused(phone);
  expect(await scoreOf(phone)).toMatchObject({ grade: 20, level: "call_first" });
  expect(await scoreOf(phone, w.shop2)).toEqual({
    ...{ received: 1, refused: 4, unreached: 0, grade: null, level: "one_sided" },
  });
  await refused(phone, 0, { merchantId: w.shop2 });
  expect(await scoreOf(phone, w.shop2)).toMatchObject({ grade: 16, level: "call_first" });
});
