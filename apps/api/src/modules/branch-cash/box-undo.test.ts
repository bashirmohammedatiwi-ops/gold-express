/** التراجع عن جرد الصندوق: من يستطيعه ومتى، وما يمنعه، والدفتر بعده كما كان قبله */
import { type BoxCheck, type BranchDayNow, notesOf, UNDO_SECONDS } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let w: BranchWork;
let cashier: Person;
let cashierCookie: string;
let manager: string;

beforeAll(async () => {
  w = await createBranchWork();
  cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashierCookie = await w.signIn(cashier);
  manager = w.cookies.manager;
});
beforeEach(async () => {
  await resetMoney(w);
  await putInBox(w, cashier.id, w.basra.id, 300_000);
});
afterAll(() => w.close());

const post = (cookie: string, path: string, body: object = {}) =>
  w.call(cookie, "POST", `/api/${path}`, body);
/** يعدّ ويثبّت الفرق إن وُجد */
async function check(amount: number, cookie = cashierCookie): Promise<BoxCheck> {
  const body = { notes: notesOf(amount) };
  const counted = await w.must<BoxCheck>(cookie, "POST", "/api/box-checks", body);
  if (counted.closedAt) return counted;
  const note = { note: "عددته مرتين" };
  return w.must<BoxCheck>(cookie, "POST", `/api/box-checks/${counted.id}/accept`, note);
}
const undo = (cookie: string, { id }: BoxCheck, note: string | null = null) =>
  post(cookie, `box-checks/${id}/undo`, { note });
/** كأن الجرد مضى عليه هذا القدر */
const age = (seconds: number) =>
  w.owner.query(`update box_checks set closed_at = closed_at - interval '${seconds} seconds'`);
const LATE = UNDO_SECONDS + 60;
const listed = async (cookie: string, { id }: BoxCheck) =>
  (await w.must<{ items: BoxCheck[] }>(cookie, "GET", "/api/box-checks")).items.find(
    (one) => one.id === id,
  );
const boxState = async () =>
  (await w.must<BranchDayNow>(manager, "GET", `/api/branch-day?branchId=${w.basra.id}`)).boxes[0]
    ?.state;
const failures = async () =>
  (await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"))).filter((r) => r.failures > 0);

describe("بعد الضغطة مباشرة", () => {
  test("صاحبه يتراجع بلا سبب، فيعود الصندوق كما كان، وتُغلق قضية النقص، ويبقى الجرد محفوظاً", async () => {
    const checked = await check(290_000);
    expect(checked).toMatchObject({ undo: "now", undone: null, difference: -10_000 });
    expect(await balances(w)).toMatchObject({ cash_box: 290_000, difference: 10_000 });
    const back = await undo(cashierCookie, checked);
    expect(back.json()).toMatchObject({
      undo: null,
      undone: { byName: expect.stringContaining("accountant") },
    });
    expect(await balances(w)).toEqual({ cash_box: 300_000, bank: -300_000 });
    expect(await boxState()).toBe("waiting");
    const { rows } = await w.owner.query("select stage, outcome from cases");
    expect(rows).toEqual([{ stage: "closed", outcome: "count_undone" }]);
    expect(await failures()).toEqual([]);

    // الدفتر يحفظ القيدين، ولم يُمح منهما شيء
    const { rows: entries } = await w.owner.query(
      "select kind from ledger_entries where document_id = $1 order by id",
      [checked.id],
    );
    expect(entries.map(({ kind }) => kind)).toEqual(["shortage", "box_check_undone"]);
    expect((await undo(cashierCookie, checked)).json().code).toBe("already_undone");
  });

  test("المطابق يُلغى بلا قيد، ويُجرد الصندوق من جديد", async () => {
    const checked = await check(300_000);
    expect(await boxState()).toBe("checked");
    expect((await undo(cashierCookie, checked)).statusCode).toBe(200);
    expect(await boxState()).toBe("waiting");
    const again = await check(300_000);
    expect(again.id).not.toBe(checked.id);
    expect(await boxState()).toBe("checked");
    expect(await failures()).toEqual([]);
  });

  test("ضغطتان معاً: يُكتب القيد المعاكس مرة واحدة", async () => {
    const checked = await check(290_000);
    const both = await Promise.all([undo(cashierCookie, checked), undo(cashierCookie, checked)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await balances(w)).toEqual({ cash_box: 300_000, bank: -300_000 });
  });
});

describe("خلال يوم", () => {
  test("صاحبه لا يلغي جرده، ومن يعتمد النقد في فرعه يلغيه بسبب", async () => {
    const checked = await check(305_000);
    await age(LATE);
    expect((await undo(cashierCookie, checked, "أخطأت")).statusCode).toBe(403);
    expect(await listed(cashierCookie, checked)).toMatchObject({ undo: null });
    // زميله لا يعتمد النقد، ومدير فرع آخر لا يراه
    expect((await undo(w.cookies.witness, checked, "أخطأ")).statusCode).toBe(404);
    expect((await undo(w.cookies.mosulManager, checked, "أخطأ")).statusCode).toBe(404);
    expect(await listed(manager, checked)).toMatchObject({ undo: "reason" });
    expect((await undo(manager, checked)).json().fields).toHaveProperty("note");
    expect((await undo(manager, checked, "حزمة عُدّت مرتين")).statusCode).toBe(200);
    expect(await listed(manager, checked)).toMatchObject({
      undone: { byName: expect.any(String), note: "حزمة عُدّت مرتين" },
    });
    expect(await balances(w)).toEqual({ cash_box: 300_000, bank: -300_000 });
    const { rows } = await w.owner.query(
      "select after->>'note' as note from audit_log where action = 'cash.box_check_undone' order by at desc limit 1",
    );
    expect(rows).toEqual([{ note: "حزمة عُدّت مرتين" }]);
  });

  test("بعد يوم يبقى كما هو", async () => {
    const checked = await check(290_000);
    await age(24 * 3600 + 60);
    expect(await listed(manager, checked)).toMatchObject({ undo: null });
    expect((await undo(manager, checked, "أخطأ في العدّ")).statusCode).toBe(403);
  });

  test("صندوق الإدارة العامة يلغي جرده غير صاحبه من الإدارة، ولا يراه مدير فرع", async () => {
    const treasurer = await w.addPerson("accountant", "company");
    await putInBox(w, treasurer.id, null, 100_000);
    const checked = await check(99_000, await w.signIn(treasurer));
    await age(LATE);
    expect((await undo(manager, checked, "أخطأ في العدّ")).statusCode).toBe(404);
    expect(await listed(w.cookies.admin, checked)).toMatchObject({ undo: "reason" });
    expect((await undo(w.cookies.admin, checked, "أخطأ في العدّ")).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 400_000 });
  });
});

describe("ما يمنعه", () => {
  const refused = async (checked: BoxCheck, code: string) => {
    expect(await listed(manager, checked)).toMatchObject({ undo: null });
    expect((await undo(manager, checked, "أخطأ في العدّ")).json().code).toBe(code);
  };

  test("جُرد بعده: يُلغى الأخير وحده", async () => {
    const first = await check(290_000);
    const second = await check(285_000);
    await age(LATE);
    await refused(first, "undo_later");
    expect((await undo(manager, second, "أخطأ في العدّ")).statusCode).toBe(200);
    expect((await undo(manager, first, "أخطأ في العدّ")).statusCode).toBe(200);
    expect(await balances(w)).toEqual({ cash_box: 300_000, bank: -300_000 });
    expect(await failures()).toEqual([]);
  });

  test("انتهى يوم الفرع بعده", async () => {
    const checked = await check(290_000);
    await w.must(manager, "POST", "/api/branch-days", { branchId: w.basra.id, note: null });
    expect((await undo(cashierCookie, checked)).json().code).toBe("undo_day");
    await age(LATE);
    await w.owner.query(`alter table branch_closings disable trigger branch_closings_no_change;
      update branch_closings set closed_at = now();
      alter table branch_closings enable trigger branch_closings_no_change`);
    await refused(checked, "undo_day");
  });

  test("حُسم فرقه في قضيته", async () => {
    const checked = await check(290_000);
    await age(LATE);
    await w.must(w.cookies.admin, "POST", `/api/cases/${checked.caseId}/decision`, {
      decision: "company_bears",
      note: "فئة تالفة",
    });
    await refused(checked, "undo_case");
    expect(await balances(w)).toMatchObject({ cash_box: 290_000, difference_expense: 10_000 });
  });

  test("خرج نقد الزيادة من الصندوق", async () => {
    const checked = await check(305_000);
    await putInBox(w, cashier.id, w.basra.id, -302_000);
    const res = await undo(cashierCookie, checked);
    expect(res.json().code).toBe("undo_spent");
    expect(await balances(w)).toMatchObject({ cash_box: 3000, customer_deposit: 5000 });
  });
});
