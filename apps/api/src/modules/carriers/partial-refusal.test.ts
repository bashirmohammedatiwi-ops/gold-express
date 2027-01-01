/** سلّمت الشركة قسماً بمبلغ أقل ورفض التاجر: قضية، والإدارة تقرر من يدفع الفرق */
import { randomUUID } from "node:crypto";
import type {
  AccountKind,
  CarrierLine,
  CarrierStatuses,
  CaseDetail,
  FollowUp,
  Me,
  ShipmentAmounts,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { fakeCompany, giveTo, startCarrier } from "../../../test/carrier.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { balances } from "../../../test/money.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let b: BranchWork;
let company: Awaited<ReturnType<typeof fakeCompany>>;
let owner: Device;
let support: string;
let id: number;
let number: string;
beforeAll(async () => {
  b = await createBranchWork();
  company = await fakeCompany();
  id = await startCarrier(b, "api", company.link());
  owner = await createMerchantApp(b).join("07801111111");
  await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
});
afterAll(async () => {
  await b.close();
  await company.close();
});
beforeEach(async () => {
  number = await b.stored({ pieces: 3 });
  await giveTo(b, id, number);
  await b.app.background.runNow("carrier_send");
  await hear({ status: "partially_delivered", cod_amount: 30_000 });
});

async function hear(change: Parameters<typeof company.change>[1]) {
  company.change(number, change, true);
  await b.app.background.runNow("carrier_news");
}
const call = (result: string, over: object = {}) =>
  b.call(support, "POST", `/api/shipments/${number}/calls`, {
    ...{ requestId: randomUUID(), party: "merchant", result },
    ...{ postponedTo: null, phone: null, note: null, ...over },
  });
const refuse = (over: object = {}) =>
  call("refused_amount", { cash: 30_000, note: "قال: لم أوافق", ...over });
const tell = (meaning: string, over: object = {}) =>
  b.call(support, "POST", `/api/carriers/${id}/results`, {
    ...{ requestId: randomUUID(), number, meaning, amount: null },
    ...{ reason: null, postponedTo: null, note: "", ...over },
  });
const task = async () =>
  (await b.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups")).items.find(
    (one) => one.number === number,
  );
const file = async () => {
  const { rows } = await b.owner.query(
    `select c.id from cases c join shipments s on s.id = c.shipment_id
     where s.number = $1 and c.kind = 'carrier_partial'`,
    [number],
  );
  return b.must<CaseDetail>(b.cookies.admin, "GET", `/api/cases/${rows[0]?.id}`);
};
const decide = (cookie: string, caseId: number, decision: string) =>
  b.call(cookie, "POST", `/api/cases/${caseId}/decision`, { decision, note: "سألنا الشركة" });
const line = async () =>
  (
    await b.must<{ items: CarrierLine[] }>(
      b.cookies.admin,
      "GET",
      `/api/carriers/${id}/lines?filter=open`,
    )
  ).items.find((one) => one.number === number);
const moved = async (work: () => Promise<unknown>) => {
  const before = await balances(b);
  await work();
  const after = await balances(b);
  return (account: AccountKind) => (after[account] ?? 0) - (before[account] ?? 0);
};
/** back null: يوافق على المبلغ وحده، ولا قطع ترجع */
async function agree(
  amount: number,
  back: object | null = { kind: "partial", pieces: 2, what: "قميص وحذاء" },
): Promise<void> {
  const path = `/api/shipments/${number}/amounts`;
  await b.must(support, "POST", path, {
    ...{ requestId: randomUUID(), amount, note: null },
    ...(back ? { back } : { reason: "cannot_pay" }),
  });
  const { items } = await b.must<ShipmentAmounts>(support, "GET", path);
  await owner.must("POST", `amounts/${items[0]?.id}/answer`, { answer: "approve" });
}
async function refused(): Promise<number> {
  const answer = await refuse();
  expect(answer.statusCode, answer.body).toBe(200);
  return (await file()).id;
}

describe("قبل جواب التاجر", () => {
  test("المهمة لا تنتهي بموعد ولا براجع، وعدم رده يبقيها عنده", async () => {
    for (const [result, over] of [
      ["merchant_return", {}],
      ["merchant_date", { postponedTo: "2030-01-01" }],
    ] as const) {
      expect((await call(result, over)).json().code).toBe("wrong_answer");
    }
    expect((await call("no_answer")).statusCode).toBe(200);
    expect(await task()).toMatchObject({ kind: "carrier_partial", party: "merchant" });
  });

  test("لا خبر منها ولا مسح في مخزننا يغيّر الشحنة", async () => {
    await hear({ status: "returned" });
    await hear({ status: "delivered" });
    const scanned = await b.call(b.cookies.store, "POST", `/api/carriers/${id}/returns`, {
      ...{ branchId: b.basra.id, code: number },
    });
    expect(scanned.json().code).toBe("part_waits");
    const back = await b.act(support, number, "confirm_return", { note: "راجع" });
    expect(back.statusCode).toBe(409);
    expect(await b.get(number)).toMatchObject({ status: "out_for_delivery", direction: "forward" });
    expect(await task()).toMatchObject({ kind: "carrier_partial" });
  });

  test("سألها موظف فقالت غير ذلك: يكتب ما تغير، وتنتهي المهمة", async () => {
    const failed = { reason: "refused" };
    expect((await tell("failed", failed)).statusCode).toBe(422);
    expect((await tell("failed", { ...failed, note: "أخطأ مندوبهم" })).statusCode).toBe(200);
    expect((await task())?.kind).not.toBe("carrier_partial");
  });

  test("جواب الرفض لهذه المهمة وحدها، ومبلغه أقل من مبلغها", async () => {
    expect((await refuse({ cash: 50_000 })).statusCode).toBe(422);
    expect((await refuse({ note: null })).statusCode).toBe(422);
    number = await b.stored();
    expect((await refuse()).json().code).toBe("wrong_answer");
  });
});

test("شركة بلا نظام: يسجل الموظف ما قالته، فيصير سؤال التاجر مهمة", async () => {
  const other = await startCarrier(b, "manual");
  number = await b.stored({ pieces: 3 });
  await giveTo(b, other, number);
  const told = await b.must(support, "POST", `/api/carriers/${other}/results`, {
    ...{ requestId: randomUUID(), number, meaning: "partial", amount: 20_000 },
    ...{ reason: null, postponedTo: null, note: "بالهاتف" },
  });
  expect(told).toEqual({ asksMerchant: true });
  expect(await b.get(number)).toMatchObject({ status: "out_for_delivery" });
  expect(await task()).toMatchObject({ note: expect.stringContaining("20,000") });
});

describe("رفض، ففُتحت قضية بيننا وبين الشركة", () => {
  test("تنتهي المهمة، والفرق وحده قيمتها، وتكرار الخبر لا يفتح مهمة ثانية", async () => {
    await refused();
    expect(await task()).toBeUndefined();
    expect(await file()).toMatchObject({ kind: "carrier_partial", value: 20_000, closedAt: null });
    await hear({ status: "partially_delivered", cod_amount: 30_000 });
    expect(await task()).toBeUndefined();
    expect((await tell("failed", { reason: "refused", note: "أعادوها" })).json().code).toBe(
      "impossible",
    );
  });

  test("القرار للإدارة، وليس لمن فتحها ولا لمدير الفرع", async () => {
    const caseId = await refused();
    for (const cookie of [support, b.cookies.manager]) {
      expect((await decide(cookie, caseId, "carrier_bears")).statusCode).toBe(403);
    }
    const { user } = await b.must<Me>(b.cookies.admin, "GET", "/api/auth/me");
    await b.owner.query("update cases set opened_by = $1 where id = $2", [user.id, caseId]);
    expect((await file()).decisions).toEqual([]);
    expect((await file()).steps).not.toContain("close");
  });

  test("يُقرر الفرق ويُغيَّر عنوان الطرد الذي عليه أجرة الطلب في اللحظة نفسها: ينجح الاثنان", async () => {
    await b.owner.query("update carriers set debt_ceiling = 100000000 where merchant_id = $1", [
      id,
    ]);
    for (let round = 0; round < 8; round++) {
      const first = await b.stored({
        ...{ codAmount: 50_000, pieces: 3 },
        moreParcels: [{ codAmount: 60_000, declaredValue: null, pieces: 1, description: "طرد" }],
      });
      const bearer = (await b.get(first)).siblings[0]?.number ?? "";
      number = first;
      await giveTo(b, id, number);
      expect((await tell("partial", { amount: 30_000 })).statusCode).toBe(200);
      const caseId = await refused();
      const both = await Promise.all([
        decide(b.cookies.admin, caseId, "carrier_bears"),
        b.call(b.cookies.admin, "POST", `/api/shipments/${bearer}/changes`, {
          ...{ requestId: randomUUID(), asker: "customer", kind: "address", value: "مقابل السوق" },
          reason: null,
        }),
      ]);
      expect(both.filter((one) => one.statusCode >= 300).map((one) => one.body)).toEqual([]);
      expect(await b.get(number)).toMatchObject({ status: "delivered", fee: 5000 });
    }
  });

  test("عليها: 50,000 كلها، وللتاجر حقه كاملاً، ولا يرجع إليه شيء", async () => {
    const caseId = await refused();
    const change = await moved(async () => {
      expect((await decide(b.cookies.admin, caseId, "carrier_bears")).statusCode).toBe(200);
    });
    // أجرتها 4,000 وأجرتنا 5,000، كأنها سُلّمت كاملة
    expect(change("carrier_due")).toBe(46_000);
    expect(change("merchant_due")).toBe(45_000);
    expect(change("difference_expense")).toBe(0);
    expect(await line()).toMatchObject({ cash: 50_000, saidCash: 30_000, isDisputed: false });
    expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 50_000 });
    expect((await b.call(b.cookies.admin, "GET", `/api/shipments/${number}-R1`)).statusCode).toBe(
      404,
    );
    expect(await file()).toMatchObject({ outcome: "carrier_bears" });

    // تكرر خبرها، أو ترجع قطعاً دفعت ثمنها: لا جديد
    const unread = async () =>
      (
        await b.must<CarrierStatuses>(b.cookies.admin, "GET", `/api/carriers/${id}/statuses`)
      ).refused.filter((one) => one.number === number).length;
    const before = await unread();
    await hear({ status: "partially_delivered", cod_amount: 30_000 });
    await hear({ status: "returned" });
    expect(await unread()).toBe(before);
    const undo = await b.act(b.cookies.manager, number, "correct_delivery", { note: "خطأ" });
    expect(undo.json().code).toBe("amount_decided");
  });

  test("علينا: عليها ما قبضته، والفرق كلفة علينا، والتاجر لا ينقص حقه", async () => {
    const caseId = await refused();
    const change = await moved(() => decide(b.cookies.admin, caseId, "company_bears"));
    expect(change("carrier_due")).toBe(26_000);
    expect(change("difference_expense")).toBe(20_000);
    expect(change("merchant_due")).toBe(45_000);
    expect((await file()).lateCash).toBeNull();
    const checks = await b.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
    expect(checks.filter(({ failures }) => failures > 0)).toEqual([]);
  });

  test("لم يُسلَّم منها شيء: تكمل طريقها عند الشركة كما كانت", async () => {
    const caseId = await refused();
    const change = await moved(() => decide(b.cookies.admin, caseId, "not_delivered"));
    expect(change("merchant_due")).toBe(0);
    expect(await file()).toMatchObject({ outcome: "not_proven" });
    expect((await tell("failed", { reason: "refused", note: "" })).statusCode).toBe(200);
  });

  test("فضّل التاجر قطعه فوافق على الأقل: يُسجل القسم، وتُغلق وحدها", async () => {
    const caseId = await refused();
    await agree(30_000);
    expect((await decide(b.cookies.admin, caseId, "carrier_bears")).json().code).toBe(
      "merchant_agreed",
    );
    const told = await tell("partial", { amount: 30_000 });
    expect(told.statusCode, told.body).toBe(200);
    expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 30_000 });
    expect((await b.get(`${number}-R1`)).direction).toBe("return");
    expect(await file()).toMatchObject({ outcome: "solved" });
  });

  test("وافق على المبلغ وحده بلا قطع: لا يقررها أحد بعده، وتُسجل كلها بما وافق عليه", async () => {
    const caseId = await refused();
    await agree(30_000, null);
    for (const verdict of ["carrier_bears", "company_bears"]) {
      const answer = await decide(b.cookies.admin, caseId, verdict);
      expect(answer.json().code).toBe("merchant_agreed");
    }
    expect((await tell("delivered", { amount: 30_000 })).statusCode).toBe(200);
    expect(await file()).toMatchObject({ outcome: "solved" });
    expect((await file()).events.at(-1)?.note).toContain("بموافقة التاجر");
  });

  test("«سُلّمت كلها»: لا ينهيها موظف بقوله، ونظام الشركة إذا أقرّ بالمبلغ كله ينهيها", async () => {
    await refused();
    expect((await tell("delivered", { amount: 50_000 })).json().code).toBe("part_waits");
    expect(await file()).toMatchObject({ closedAt: null });
    await hear({ status: "delivered", cod_amount: 50_000 });
    expect(await file()).toMatchObject({ outcome: "solved" });
    expect((await file()).events.at(-1)?.note).toContain("قالت الشركة");
    expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 50_000 });
  });

  test("لا تُعلن مفقودة وقسمها ينتظر، وإلا بقيت قضيتها بلا قرار", async () => {
    await refused();
    const lost = await b.act(b.cookies.manager, number, "declare_lost", { note: "ضاعت عندهم" });
    expect(lost.json().code).toBe("part_waits");
  });
});
