/** «حسابي» في هاتف المندوب: أيامه وعمولته، واعتراضه على نقص عُدّ عليه */
import type { CaseDetail, CashClosing, OwnDays } from "@dahab/shared";
import { isoDayOf } from "@dahab/shared";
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
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const daysOf = (cookie = w.cookies.courier, query = "") =>
  w.must<OwnDays>(cookie, "GET", `/api/courier-app/days${query}`);
const object = (closingId: number, note: string, cookie = w.cookies.courier) =>
  w.call(cookie, "POST", `/api/courier-app/closings/${closingId}/objection`, { note });
const caseOf = async (closingId: number) => {
  const { caseId } = await w.must<CashClosing>(
    w.cookies.manager,
    "GET",
    `/api/cash-closings/${closingId}`,
  );
  return w.must<CaseDetail>(w.cookies.manager, "GET", `/api/cases/${caseId}`);
};
/** كأن كل تسليماته كانت قبل هذه الأيام */
const age = (days: number) =>
  w.owner.query("update merchant_dues set at = at - make_interval(days => $1)", [days]);

describe("أيامه", () => {
  test("كل يوم بعدد تسليماته وعمولته ونقده الذي عُدّ، ولا يراها غيره", async () => {
    const id = await deliverAndCount(w, courier, 0);
    const { items } = await daysOf();
    expect(items).toEqual([
      {
        ...{ day: isoDayOf(new Date()), delivered: 1, commission: expect.any(Number) },
        pickupPay: 0,
        closings: [
          {
            ...{ id, counted: expect.any(Number), difference: 0 },
            ...{ isSettled: false, objectedAt: null, canObject: false },
          },
        ],
      },
    ]);
    const [day] = items;
    expect(day?.commission).toBeGreaterThan(0);
    expect((day?.commission ?? 0) + (day?.closings[0]?.counted ?? 0)).toBe(50_000);
    expect((await daysOf(w.cookies.courier2)).items).toEqual([]);
    expect((await w.call(w.cookies.store, "GET", "/api/courier-app/days")).statusCode).toBe(403);
  });

  test("شهر في كل مرة، حتى أول تسليم له", async () => {
    await deliverAndCount(w, courier, 0);
    await age(62);
    const now = await daysOf();
    expect(now.items).toEqual([]);
    const months = [now.nextCursor];
    for (let page = now; page.nextCursor !== null && months.length < 5; ) {
      page = await daysOf(w.cookies.courier, `?cursor=${page.nextCursor}`);
      months.push(page.nextCursor);
      if (page.nextCursor === null) expect(page.items).toHaveLength(1);
    }
    expect(months.at(-1)).toBeNull();
    expect(
      (await w.call(w.cookies.courier, "GET", "/api/courier-app/days?cursor=202613")).json(),
    ).toMatchObject({ code: "invalid" });
  });
});

describe("اعتراضه على النقص", () => {
  test("يصل قضيته بكلماته مرة واحدة، ولا يعترض غيره", async () => {
    const id = await deliverAndCount(w, courier, 5000);
    expect((await daysOf()).items[0]?.closings[0]).toMatchObject({
      ...{ difference: -5000, canObject: true, objectedAt: null },
    });
    expect((await object(id, "سلّمتها كاملة", w.cookies.courier2)).statusCode).toBe(404);
    expect((await object(id, "")).statusCode).toBe(422);
    expect((await object(id, "سلّمتها كاملة أمام حسن")).statusCode).toBe(200);
    // أعاد الهاتف إرسالها
    expect((await object(id, "سلّمتها كاملة أمام حسن")).statusCode).toBe(200);
    const said = (await caseOf(id)).events.filter(({ kind }) => kind === "objected");
    expect(said.map(({ note }) => note)).toEqual(["سلّمتها كاملة أمام حسن"]);
    expect((await daysOf()).items[0]?.closings[0]).toMatchObject({
      ...{ canObject: false, objectedAt: expect.any(String), isSettled: false },
    });
  });

  test("بعد أن تُحسم لا اعتراض، ولا على عدّ مطابق", async () => {
    const id = await deliverAndCount(w, courier, 5000);
    const about = await caseOf(id);
    await w.must(w.cookies.manager, "POST", `/api/cases/${about.id}/decision`, {
      ...{ decision: "company_bears", note: "خطأ في العدّ" },
    });
    expect((await object(id, "سلّمتها كاملة")).json().code).toBe("case_settled");
    expect((await daysOf()).items[0]?.closings[0]).toMatchObject({
      ...{ isSettled: true, canObject: false },
    });
    await resetMoney(w);
    expect((await object(await deliverAndCount(w, courier, 0), "لا شيء")).statusCode).toBe(404);
  });
});
