import {
  type CallsReport,
  calledList,
  enteredList,
  type FilterValues,
  type ShipmentTotals,
  type StaffReport,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let first: Person;
let second: Person;
const cookies: Record<string, string> = {};
const TODAY = { from: inDays(0), to: inDays(0) };

const support = async () => {
  const person = await w.addPerson("support", "branch", { branchId: w.basra.id });
  cookies[person.id] = await w.signIn(person);
  return person;
};
const cookieOf = ({ id }: Person) => cookies[id] ?? "";
const call = (who: Person, number: string, result: string, over: object = {}) =>
  w.must(cookieOf(who), "POST", `/api/shipments/${number}/calls`, {
    ...{ requestId: crypto.randomUUID(), party: "customer", result, postponedTo: null },
    ...{ phone: null, note: null, ...over },
  });
/** تذكرة فُتحت قبل دقائق، ورد عليها هذا الموظف الآن */
async function answered(who: Person, minutes: number, then?: Person): Promise<void> {
  const { id } = await w.must<{ id: number }>(cookieOf(who), "POST", "/api/tickets", {
    ...{ requestId: crypto.randomUUID(), asker: "customer", topic: "pickup", priority: null },
    ...{ number: null, merchantId: null, name: "أم علي", phone: "07701112233", aboutId: null },
    text: "متى يصل المندوب؟",
  });
  await w.owner.query(
    `update tickets set created_at = now() - make_interval(mins => $2), owner_id = $3
     where id = $1`,
    [id, minutes, who.id],
  );
  const reply = { step: "reply", note: "نتصل بك اليوم" };
  await w.must(cookieOf(who), "POST", `/api/tickets/${id}/steps`, reply);
  if (!then) return;
  // انتقلت إلى غيره وأنهاها
  await w.owner.query(
    `update tickets set status = 'closed', closed_at = now(), outcome = 'confirmed',
      quiet_since = null, owner_id = $2 where id = $1`,
    [id, then.id],
  );
}

beforeAll(async () => {
  w = await createBranchWork();
  await w.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  first = await support();
  second = await support();
  const failed = async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    return number;
  };
  const [one, two] = [await failed(), await failed()];
  await call(first, one, "no_answer");
  await call(second, one, "date_set", { postponedTo: inDays(1) });
  await call(first, two, "never_ordered");
  await answered(first, 10);
  await answered(first, 30, second);
});
afterAll(() => w.close());

const query = (extra: object = {}) =>
  new URLSearchParams({ ...TODAY, ...extra } as Record<string, string>);
const staff = (cookie: string, extra: object = {}) =>
  w.must<StaffReport>(cookie, "GET", `/api/reports/staff?${query(extra)}`);
const calls = (cookie: string, extra: object = {}) =>
  w.must<CallsReport>(cookie, "GET", `/api/reports/calls?${query(extra)}`);
const listed = async (cookie: string, filters: FilterValues) =>
  (
    await w.must<ShipmentTotals>(
      cookie,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

test("لكل موظف ما أدخله واتصالاته وتذاكره. وأول رد لمن كتبه لا لمن أنهاها", async () => {
  const { items, total } = await staff(w.cookies.admin);
  const of = ({ id }: Person) => items.find(({ key }) => key === id);
  expect(of(first)).toMatchObject({ entered: 0, calls: 2, called: 2, closed: 0 });
  expect(of(first)?.firstAnswer.sample).toBe(2);
  expect(Math.round(of(first)?.firstAnswer.value ?? 0)).toBe(20);
  expect(of(second)).toMatchObject({ calls: 1, called: 1, closed: 1, firstAnswer: { sample: 0 } });
  // شحنة اتصل بشأنها اثنان شحنة واحدة في المجموع
  expect(total).toMatchObject({ entered: 2, calls: 3, called: 2, closed: 1 });
  for (const { key, entered, called } of items) {
    const filters = enteredList({ ...TODAY, by: "who" }, { key });
    if (entered > 0) expect(await listed(w.cookies.admin, filters)).toBe(entered);
    if (called > 0) {
      expect(await listed(w.cookies.admin, calledList(TODAY, { who: key }))).toBe(called);
    }
  }
});

test("مركز الاتصال: الجواب والموعد والراجع، في كل تقسيم المجموع نفسه", async () => {
  const counts = { calls: 3, reached: 2, dates: 1, returns: 1, shipments: 2 };
  for (const by of ["day", "hour", "who", "result", "branch"]) {
    const { items, total } = await calls(w.cookies.manager, { by });
    expect(total).toEqual(counts);
    expect(items.reduce((sum, row) => sum + row.calls, 0)).toBe(3);
  }
  const { items } = await calls(w.cookies.manager, { by: "result" });
  expect(items.map(({ name }) => name).sort()).toEqual(
    ["لم يرد", "لم يطلب أصلاً", "ثبّت موعداً"].sort(),
  );
  const { tickets } = await calls(w.cookies.manager);
  expect(tickets).toMatchObject({ opened: 2, answered: 2, firstAnswer: { sample: 2 } });
  expect(await listed(w.cookies.manager, calledList(TODAY, { day: TODAY.from }))).toBe(2);
});

test("أيام بلا اتصال: أصفار لا خطأ. وفرع آخر لا يرى شيئاً", async () => {
  const before = { from: "2026-03-01", to: "2026-03-02" };
  expect((await calls(w.cookies.admin, before)).total.calls).toBe(0);
  expect((await staff(w.cookies.admin, before)).items).toEqual([]);
  expect((await calls(w.cookies.mosulManager)).total.calls).toBe(0);
  expect((await staff(w.cookies.mosulManager)).rows).toBe(0);
});

test("أداء الموظفين لمن يدير وحده. وموظف الدعم يفتح مركز الاتصال", async () => {
  expect((await w.call(cookieOf(first), "GET", "/api/reports/staff")).statusCode).toBe(403);
  expect((await w.call(cookieOf(first), "GET", "/api/reports/calls")).statusCode).toBe(200);
  expect((await w.call(w.cookies.courier, "GET", "/api/reports/calls")).statusCode).toBe(403);
});
