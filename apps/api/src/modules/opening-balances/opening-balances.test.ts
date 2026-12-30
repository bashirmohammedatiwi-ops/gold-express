/** بعد نقل الفرع: جواب التاجر واعتراضه، وقرار الإدارة، والتصحيح والإضافة. الحالات كما كُتبت في المستند */
import { randomUUID } from "node:crypto";
import type {
  CaseOpening,
  LedgerCheckResult,
  OpeningMove,
  OpeningStatementList,
  OwnMoney,
  OwnOpeningPage,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { createNight, LINE, type Night, SHOPS } from "../../../test/opening-night.ts";
import { newPhoto } from "../../../test/photo.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let n: Night;
/** من الإدارة ولم يوافق على الدفعة، ومعه من ليس مديراً عاماً */
let decider: string;
let general: string;
let owner: Device;
let merchantId: number;

const rows = async (sql: string, values: unknown[] = []) =>
  (await n.b.owner.query(sql, values)).rows;
const failures = async (): Promise<LedgerCheckResult[]> =>
  (await n.b.db.asSystem((tx) => checkLedger(tx, "2026-12-26"))).filter((r) => r.failures > 0);
const page = () => owner.must<OwnOpeningPage>("GET", "opening");
const statement = async () => (await page()).statement;
/** اعتراضاته كلها، وآخرها الأخير */
const objectionsNow = async () => (await statement())?.objections ?? [];
const answer = (body: object) => owner.call("POST", "opening/answer", body);
const money = () => owner.must<OwnMoney>("GET", "money");
const dues = async () =>
  (await owner.must<{ items: { id: number; amount: number }[] }>("GET", "dues?kind=opening")).items;
const due = async () => 0 - (await n.ledgerOf("merchant_due", { merchant: merchantId }));
/** في الدفتر دائن، والمستند يكتبه بإشارته */
const opening = async () => 0 - (await n.ledgerOf("opening_balance"));
const caseOf = async (kind: string) =>
  (
    await rows("select id from cases where kind = $1 and closed_at is null order by id desc", [
      kind,
    ])
  )[0]?.id;
const decide = (by: string, caseId: number, body: object) =>
  n.b.call(by, "POST", `/api/cases/${caseId}/opening-decision`, {
    note: "راجعنا الأوراق",
    ...body,
  });
const fileOf = (by: string, caseId: number) =>
  n.b.must<CaseOpening>(by, "GET", `/api/cases/${caseId}/opening`);
const move = (by: string, body: object) =>
  n.b.call(by, "POST", "/api/opening-moves", { requestId: randomUUID(), ...body });
const sign = (by: string, id: number, what = "approve", body?: object) =>
  n.b.call(by, "POST", `/api/opening-moves/${id}/${what}`, body);
const agreeOnPaper = async (id: number, by = n.cookies.manager) =>
  n.sendPaper(by, `opening-moves/${id}`, "77", await newPhoto());
const approveBoth = async (id: number): Promise<OpeningMove> => {
  expect((await sign(n.cookies.manager, id)).statusCode).toBe(200);
  const res = await sign(decider, id);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const confirm = () =>
  n.b.must(n.cookies.office, "POST", `/api/opening-statements/${merchantId}/confirm`, {
    note: "اتصلنا به وأكد رصيده",
  });
const signed = async (by: string, paper: string) =>
  n.signPaper(by, merchantId, paper, await newPhoto());
const parcel = async () => ({
  ...{ storeId: null, recipientName: "أم حسين", recipientPhone: "07701234567" },
  ...{ areaId: (await rows("select id from areas where name = 'العشار'"))[0].id },
  ...{ address: "قرب الجسر", pieces: 1, visits: 0 },
});
const agreed = { answer: "agreed" };

beforeAll(async () => {
  n = await createNight();
  await rows(`insert into roles (key, label, hint, permissions, grants, requires_mfa)
    select 'cases_desk', 'مكتب القضايا', hint, array_remove(permissions, 'system.manage'), '{}', true
    from roles where key = 'hq_admin'`);
  await rows("insert into role_scopes (role, scope) values ('cases_desk', 'company')");
  decider = await n.b.signIn(await n.b.addPerson("cases_desk", "company"));
  general = await n.b.signIn(await n.b.addPerson("hq_admin", "company"));
  // حسابات التجار تُنشأ من ملفهم، ثم تبدأ كل حالة بدفعتها
  const first = await n.start();
  await n.upload(first, "merchants", SHOPS);
  await n.b.must(n.cookies.manager, "POST", `/api/openings/${first}/merchants`);
  owner = await createMerchantApp(n.b).join(SHOPS[0]?.phone ?? "");
  merchantId = await n.merchantAt("101");
});
beforeEach(() => n.startOver());
afterAll(() => n.b.close());

const OLD = { merchant: "101", reason: "رصيد سابق", net: 850_000 };

describe("جواب التاجر", () => {
  test("ن18 ون24: لم يجب، فيقف القديم وحده ويُدفع له الجديد. وموافقته تفتح الباقي", async () => {
    await n.open({
      dues: [OLD],
      shipments: [{ oldNumber: "N-1", merchant: "101", cash: 50_000 }],
      isCarried: true,
    });
    expect(await money()).toMatchObject({ available: 0 });
    const payout = { requestId: randomUUID(), amount: null, method: "at_branch" };
    expect((await owner.call("POST", "payouts", payout)).statusCode).toBe(409);
    const { number } = (await rows("select number from shipments where old_number = 'N-1'"))[0];
    await n.b.mustAct(n.cookies.courier, number, "deliver");
    await rows("update merchant_dues set cash_at = now() where kind = 'delivery'");
    expect(await money()).toMatchObject({ available: 45_000 });
    expect(await statement()).toMatchObject({
      ...{ balance: 850_000, lineCount: 1, shipmentCount: 1, isConfirmed: true, answer: null },
    });
    expect((await answer(agreed)).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 895_000 });
    expect((await answer(agreed)).statusCode).toBe(409);
  });

  test("ن4: ما نعترف به يُدفع، والخلاف وحده في قضية تحكم فيها الإدارة", async () => {
    await n.open({ dues: [OLD] });
    const missing = { dueId: null, oldNumber: "X-9", said: 70_000, note: "سلّمتموها ولم تُكتب" };
    expect((await answer({ answer: "objected", objections: [missing] })).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 850_000 });
    expect(await due()).toBe(850_000);
    const again = await answer({ answer: "objected", objections: [missing] });
    expect(again.json().message).toContain("من قبل");

    const caseId = await caseOf("opening_objection");
    const [objection] = await objectionsNow();
    const accept = (amount: number) => ({
      ...{ decision: "objection", document: null },
      accepted: [{ objectionId: objection?.id, amount }],
    });
    const seen = await fileOf(decider, caseId);
    expect(seen).toMatchObject({
      merchantId,
      decisions: ["objection"],
      refusal: null,
      parcel: null,
    });
    expect(seen.objections).toMatchObject([{ written: null, said: 70_000, note: missing.note }]);
    // من وافق على الدفعة أو وقّعها لا يحكم فيها، ولا يُزاد على ما طلبه
    expect(await fileOf(n.cookies.approver, caseId)).toMatchObject({
      ...{ decisions: [], refusal: expect.stringContaining("وافقت على هذه الدفعة") },
    });
    expect((await decide(n.cookies.approver, caseId, accept(50_000))).statusCode).toBe(403);
    expect((await decide(n.cookies.manager, caseId, accept(50_000))).statusCode).toBe(403);
    expect((await decide(decider, caseId, accept(80_000))).statusCode).toBe(422);
    expect((await decide(decider, caseId, { decision: "delivered" })).statusCode).toBe(422);
    const before = await opening();
    expect((await decide(decider, caseId, accept(50_000))).statusCode).toBe(200);
    expect(await due()).toBe(900_000);
    expect((await opening()) - before).toBe(-50_000);
    expect(await money()).toMatchObject({ available: 900_000 });
    // ما كتبناه بعد النقل ليس من كشفه، فلا يدور الاعتراض على نفسه
    const added = (await dues()).find(({ amount }) => amount === 50_000);
    const onAdded = { dueId: added?.id, oldNumber: null, said: 60_000, note: "أريد أكثر" };
    const loop = await answer({ answer: "objected", objections: [onAdded] });
    expect([loop.statusCode, loop.json().code]).toEqual([409, "after_opening"]);
    expect(await objectionsNow()).toMatchObject([{ said: 70_000, accepted: 50_000 }]);
    expect((await decide(decider, caseId, accept(50_000))).statusCode).toBe(409);
    expect(await failures()).toEqual([]);
  });

  test("اعتراض على خصم يوقف الخصم وحده، والمرفوض يعود كما كان", async () => {
    const fine = { merchant: "101", reason: "أجور راجع", net: -40_000 };
    await n.open({ dues: [LINE, fine] });
    const line = (await dues()).find(({ amount }) => amount < 0);
    const wrong = (said: number) => ({
      answer: "objected",
      objections: [{ dueId: line?.id, oldNumber: null, said, note: "لم ترجع لي" }],
    });
    expect((await answer(wrong(10_000))).statusCode).toBe(422);
    expect((await answer(wrong(-40_000))).statusCode).toBe(422);
    expect((await answer(wrong(0))).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 200_000 });
    const none = { decision: "objection", document: "دفتر 12", accepted: [] };
    expect((await decide(decider, await caseOf("opening_objection"), none)).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 160_000 });
    expect(await failures()).toEqual([]);
  });

  test("الشك لصالحه حتى 100,000 لكل اعتراضاته، وفوقه المدير العام", async () => {
    await n.open({ dues: [LINE] });
    const claim = async (old: string, said: number) => {
      const objections = [{ dueId: null, oldNumber: old, said, note: "لا وصل عندي" }];
      await owner.must("POST", "opening/answer", { answer: "objected", objections });
      const id = (await objectionsNow()).at(-1)?.id;
      const body = { decision: "objection", accepted: [{ objectionId: id, amount: said }] };
      return { caseId: await caseOf("opening_objection"), body };
    };
    const small = await claim("Y-1", 60_000);
    expect(
      (await decide(decider, small.caseId, { ...small.body, document: null })).statusCode,
    ).toBe(200);
    const more = await claim("Y-2", 50_000);
    const alone = { ...more.body, document: null };
    expect((await decide(decider, more.caseId, alone)).statusCode).toBe(403);
    expect((await decide(general, more.caseId, alone)).statusCode).toBe(200);
    // ومعه وثيقة لا حد له
    const proven = await claim("Y-3", 500_000);
    const withPaper = { ...proven.body, document: "وصل 81" };
    expect((await decide(decider, proven.caseId, withPaper)).statusCode).toBe(200);
    expect(await due()).toBe(810_000);
  });

  test("لم يرد على اتصال الإدارة: موافقته من تطبيقه لا تكفي", async () => {
    await n.open({ dues: [OLD] });
    await rows("update opening_statements set confirmed_at = null, confirmed_by_name = null");
    expect((await answer(agreed)).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 0 });
    const [{ id }] = await rows("select id from openings where status = 'approved'");
    const list = (view: string) =>
      n.b.must<OpeningStatementList>(
        n.cookies.manager,
        "GET",
        `/api/opening-statements?openingId=${id}&view=${view}`,
      );
    expect((await list("unconfirmed")).items).toMatchObject([{ merchantId, answer: "agreed" }]);
    await confirm();
    expect((await list("unconfirmed")).items).toEqual([]);
    expect(await money()).toMatchObject({ available: 850_000 });
    // فرع آخر لا يرى كشوف هذا الفرع
    const other = await n.b.must<OpeningStatementList>(
      n.b.cookies.manager,
      "GET",
      `/api/opening-statements?openingId=${id}`,
    );
    expect(other.items).toEqual([]);
  });

  test("نفى رصيده في الاتصال: يؤكده ويسجّل ورقته اثنان لم يرفعا الملف، ولو حُذف بعدها", async () => {
    const id = await n.open({ dues: [OLD] });
    // كأن موظفاً في الإدارة رفع الملفات، والتاجر نفى ليلتها
    const uploader = await n.b.addPerson("hq_admin", "company");
    const uploaderCookie = await n.b.signIn(uploader);
    await rows("update opening_files set uploaded_by = $1 where opening_id = $2", [
      uploader.id,
      id,
    ]);
    await rows(
      "update opening_calls set result = 'denied', note = 'لي أقل' where opening_id = $1",
      [id],
    );
    await rows("update opening_statements set confirmed_at = null, confirmed_by = null");
    await rows("update openings set approved_at = now() - interval '91 days' where id = $1", [id]);
    await n.b.app.background.runNow("old_opening_files");
    expect(await rows("select 1 from opening_rows where opening_id = $1", [id])).toEqual([]);

    const act = (by: string, what: "confirm" | "paper") =>
      what === "paper"
        ? signed(by, "12")
        : n.b.call(by, "POST", `/api/opening-statements/${merchantId}/confirm`, {
            note: "اتصلت به وأكد",
          });
    const { items } = await n.b.must<OpeningStatementList>(
      ...([n.cookies.office, "GET", `/api/opening-statements?openingId=${id}`] as const),
    );
    expect(items).toMatchObject([{ call: { result: "denied", note: "لي أقل", amount: 850_000 } }]);
    const branchList = await n.b.must<OpeningStatementList>(
      ...([n.cookies.manager, "GET", `/api/opening-statements?openingId=${id}`] as const),
    );
    expect(branchList.items).toMatchObject([{ call: null }]);
    expect((await act(uploaderCookie, "confirm")).statusCode).toBe(403);
    expect((await act(uploaderCookie, "paper")).statusCode).toBe(403);
    expect((await act(n.cookies.office, "confirm")).statusCode).toBe(200);
    expect((await act(n.cookies.office, "paper")).statusCode).toBe(403);
    expect(await money()).toMatchObject({ available: 0 });
    expect((await act(n.cookies.manager, "paper")).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 850_000 });
  });

  test("من سجّل الورقة لا يؤكد الرصيد بعدها، ومن رفع الملف لا يحكم في اعتراض عليه", async () => {
    const id = await n.open({ dues: [OLD] });
    await rows("update opening_statements set confirmed_at = null, confirmed_by = null");
    const path = `/api/opening-statements/${merchantId}`;
    expect((await signed(n.cookies.office, "12")).statusCode).toBe(200);
    const alone = await n.b.call(n.cookies.office, "POST", `${path}/confirm`, { note: "أكد لي" });
    expect(alone.statusCode).toBe(403);
    const objections = [{ dueId: null, oldNumber: "X-1", said: 10_000, note: "لم تُكتب لي" }];
    await owner.must("POST", "opening/answer", { answer: "objected", objections });
    const caseId = await caseOf("opening_objection");
    await rows(
      "update opening_files set uploaded_by = approved_by from openings o where o.id = opening_id and o.id = $1",
      [id],
    );
    await rows("update openings set approved_by = started_by where id = $1", [id]);
    const none = { decision: "objection", document: null, accepted: [] };
    const refused = await decide(n.cookies.approver, caseId, none);
    expect([refused.statusCode, refused.json().message]).toEqual([
      403,
      expect.stringContaining("رفعت ملفات"),
    ]);
  });

  test("ينزّل كشفه القديم وحده ملفاً", async () => {
    await n.open({ dues: [LINE] });
    const file = await owner.call("GET", "../exports/my-money?format=xlsx&kind=opening");
    expect(file.statusCode, file.body).toBe(200);
  });

  test("كشف مجموعه فوق ملياري دينار يُفتح", async () => {
    await n.open({ dues: [OLD] });
    await rows("update merchant_dues set amount = 3000000000, cash_at = now() + interval '1 day'");
    expect(await statement()).toMatchObject({ correctedBy: 3_000_000_000 });
  });

  test("«لم أجدها» لرقم في كشفه أو بين شحناته: نقول له أين هو", async () => {
    await n.open({ dues: [LINE], shipments: [{ oldNumber: "N-7", merchant: "101" }] });
    const missing = (oldNumber: string) =>
      answer({
        answer: "objected",
        objections: [{ dueId: null, oldNumber, said: 60_000, note: "لم أجدها" }],
      });
    for (const [number, where] of [
      ["P-1", "سطر في كشفك"],
      ["N-7", "بين شحناتك"],
    ] as const) {
      const res = await missing(number);
      expect([res.statusCode, res.body]).toEqual([422, expect.stringContaining(where)]);
    }
    expect(await caseOf("opening_objection")).toBeUndefined();
    expect((await missing("P-2")).statusCode).toBe(200);
  });

  test("وقّع على ورقة في الفرع، ومدة الاعتراض 30 يوماً", async () => {
    await n.open({ dues: [OLD] });
    // رفع الملف، فلا يشهد على توقيع صاحبه
    expect((await signed(n.cookies.accountant, "331")).statusCode).toBe(403);
    expect((await signed(n.cookies.manager, "331")).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 850_000 });
    const objections = [{ dueId: null, oldNumber: "Z-1", said: 10_000, note: "نسيتها يومها" }];
    await rows(
      "update openings set approved_at = approved_at - interval '31 days' where status = 'approved'",
    );
    const late = await answer({ answer: "objected", objections });
    expect([late.statusCode, late.json().code]).toEqual([409, "objection_ended"]);
  });

  test("ن22: جواب التاجر لا يمنع إلغاء النقل، ويسقط معه", async () => {
    const id = await n.open({ dues: [OLD] });
    expect((await answer(agreed)).statusCode).toBe(200);
    await n.step("approver", id, "cancel", { reason: "ملف قديم" });
    expect(await statement()).toBeNull();
    expect(await due()).toBe(0);
    await n.open({ dues: [OLD] });
    expect(await statement()).toMatchObject({ answer: null });
  });
});

describe("سُلّمت في الملف وهي عندنا", () => {
  const line = { merchant: "101", oldNumber: "H-1", cash: 50_000, fee: 5_000, net: 45_000 };
  const openWith = (counted: number) =>
    n.open({ dues: [line], scanned: ["H-1"], box: { counted, booked: 1_500_000 } });
  const box = () => n.people.accountant.id;
  const never = async (missing: number) => ({
    ...{ decision: "never_delivered", boxOwnerId: box(), missing, shipment: await parcel() },
  });

  test("ن8: نقدها في الصندوق، فيصير أمانة وتدخل المخزن برقمها", async () => {
    await openWith(1_500_000);
    const before = await opening();
    const caseId = await caseOf("moved_delivered");
    expect(await fileOf(decider, caseId)).toMatchObject({
      ...{ decisions: ["delivered", "never_delivered"], parcel: { oldNumber: expect.any(String) } },
      boxes: [{ id: n.people.accountant.id }],
    });
    expect((await decide(decider, caseId, await never(20_000))).statusCode).toBe(422);
    const done = await decide(decider, caseId, await never(0));
    expect(done.statusCode, done.body).toBe(200);
    expect(await due()).toBe(0);
    expect((await opening()) - before).toBe(-5_000);
    expect(0 - (await n.ledgerOf("customer_deposit"))).toBe(50_000);
    expect(await rows("select value::int from cases where kind = 'cash_surplus'")).toEqual([
      { value: 50_000 },
    ]);
    expect(
      await rows(`select status, cod_amount::int as cash, fee::int, fee_source, current_branch_id as at
        from shipments where old_number = 'H-1' and status <> 'cancelled'`),
    ).toEqual([
      {
        status: "at_warehouse",
        cash: 50_000,
        fee: 5_000,
        fee_source: "old_system",
        at: n.branchId,
      },
    ]);
    expect(await failures()).toEqual([]);
  });

  test.each([
    { missing: 50_000, counted: 1_450_000, deposit: 0, left: [] },
    { missing: 20_000, counted: 1_480_000, deposit: 30_000, left: [] },
    { missing: 50_000, counted: 1_440_000, deposit: 0, left: [{ value: 10_000 }] },
  ])("ن23: النقص $missing بسببها يسقط عن صاحبه", async ({ missing, counted, deposit, left }) => {
    await openWith(counted);
    const before = await opening();
    const done = await decide(decider, await caseOf("moved_delivered"), await never(missing));
    expect(done.statusCode, done.body).toBe(200);
    expect(await n.ledgerOf("difference", { user: box() })).toBe(1_500_000 - counted - missing);
    expect((await opening()) - before).toBe(-5_000);
    expect(0 - (await n.ledgerOf("customer_deposit"))).toBe(deposit);
    expect(
      await rows("select value::int from cases where kind = 'cash_shortage' and closed_at is null"),
    ).toEqual(left);
    expect(await failures()).toEqual([]);
  });

  test("سُلّمت فعلاً: يتحرر سطرها كما هو", async () => {
    await openWith(1_500_000);
    expect((await answer(agreed)).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 0 });
    const caseId = await caseOf("moved_delivered");
    expect((await decide(decider, caseId, { decision: "delivered" })).statusCode).toBe(200);
    expect(await money()).toMatchObject({ available: 45_000 });
  });
});

describe("التصحيح", () => {
  const fix = (amount: number, over: object = {}) =>
    move(n.cookies.accountant, {
      ...{ kind: "correction", merchantId, amount, reason: "سطر كُتب خطأ", ...over },
    });

  test("ن5: نقص حقه ينتظر موافقته، ولو كان القديم قد دُفع. وبلا موافقته قضية", async () => {
    await n.open({ dues: [{ ...LINE, cash: 705_000, net: 700_000 }] });
    const before = await opening();
    const { id } = (await fix(-50_000)).json();
    // لا يوافق من حضّره، ولا الإدارة قبل الفرع
    expect((await sign(n.cookies.accountant, id)).statusCode).toBe(403);
    expect((await sign(decider, id)).statusCode).toBe(403);
    expect(await approveBoth(id)).toMatchObject({ status: "waiting", needsMerchant: true });
    expect(await due()).toBe(700_000);
    const [request] = (await page()).requests;
    expect(request).toMatchObject({ id, amount: -50_000, shipment: null });
    await owner.must("POST", `opening/requests/${id}`, { agree: true });
    expect(await due()).toBe(650_000);
    // الرقم الكبير يوم النقل، ومعه الفرق، فيساويان جمع أسطره
    expect(await statement()).toMatchObject({ balance: 700_000, correctedBy: -50_000 });
    expect((await dues()).reduce((sum, { amount }) => sum + amount, 0)).toBe(650_000);
    expect((await opening()) - before).toBe(50_000);
    expect(await failures()).toEqual([]);

    const { id: second } = (await fix(-10_000)).json();
    await owner.must("POST", `opening/requests/${second}`, { agree: false });
    expect(await due()).toBe(650_000);
    expect(await caseOf("opening_objection")).toEqual(expect.any(Number));
    expect((await sign(n.cookies.manager, second)).statusCode).toBe(409);
  });

  test("ن5: دُفع له كله، فيبقى الفرق ديناً عليه", async () => {
    await n.open({ dues: [{ ...LINE, cash: 705_000, net: 700_000 }] });
    await rows("update merchant_dues set paid_at = now(), waits_for = null");
    const { id } = (await fix(-50_000)).json();
    expect((await agreeOnPaper(id)).statusCode).toBe(200);
    expect(await approveBoth(id)).toMatchObject({ status: "done" });
    expect(await money()).toMatchObject({ owes: 50_000 });
  });

  test("ن26: خصم وقّعه بعد ثلاثة أيام يدخل بتاريخ يومه", async () => {
    await n.open({ dues: [{ ...LINE, cash: 505_000, net: 500_000 }] });
    const { id } = (await fix(-40_000)).json();
    // المحاسب حضّره ورفع الملفات، ورقم بلا صورة لا يثبت شيئاً
    expect((await agreeOnPaper(id, n.cookies.accountant)).statusCode).toBe(403);
    const bare = await n.sendPaper(n.cookies.manager, `opening-moves/${id}`, "77");
    expect(bare.statusCode).toBe(422);
    const agreement = (await agreeOnPaper(id)).json();
    expect(agreement).toMatchObject({ needsMerchant: false, paperPhoto: expect.anything() });
    expect((await agreeOnPaper(id)).statusCode).toBe(409);
    expect(await approveBoth(id)).toMatchObject({ status: "done", paper: "77" });
    expect(await due()).toBe(460_000);
    expect(await failures()).toEqual([]);
  });

  test("ما يزيد حقه بلا جوابه، والضغطة المكررة طلب واحد، وبعد 60 يوماً للمدير العام", async () => {
    await n.open({ dues: [LINE] });
    const requestId = randomUUID();
    const twice = [await fix(15_000, { requestId }), await fix(15_000, { requestId })];
    const [first, second] = twice.map((res) => res.json().id);
    expect(second).toBe(first);
    await rows(
      "update openings set approved_at = approved_at - interval '61 days' where status = 'approved'",
    );
    expect((await sign(n.cookies.manager, first)).statusCode).toBe(200);
    expect((await sign(decider, first)).statusCode).toBe(403);
    expect((await sign(general, first)).json()).toMatchObject({ status: "done" });
    expect(await due()).toBe(215_000);
  });
});

describe("شحنة ليست في الملف", () => {
  const add = async (wasPaid: string) =>
    move(n.cookies.accountant, {
      ...{ kind: "shipment", merchantId, branchId: n.branchId },
      shipment: {
        ...(await parcel()),
        ...{ oldNumber: "Q-1", cash: 60_000, fee: 5_000, wasPaid, evidence: "دفتر الفرع القديم" },
      },
    });
  /** حضّرها المحاسب، ووقّع التاجر أنها له */
  const added = async (wasPaid: string): Promise<number> => {
    const { id } = (await add(wasPaid)).json();
    expect((await agreeOnPaper(id)).statusCode).toBe(200);
    return id;
  };
  const deliver = async () => {
    const [{ number }] = await rows(
      "select number from shipments where old_number = 'Q-1' and status <> 'cancelled'",
    );
    // منطقتها لفرع آخر، فتوضع مع المندوب كأنها وصلت فرعه
    await rows(
      `update shipments set status = 'out_for_delivery', holder_type = 'courier', holder_user_id = $1,
         holder_name = 'مندوب', courier_id = $1, courier_name = 'مندوب', attempts = 1,
         went_out_at = now(), listed_at = now() where number = $2`,
      [n.people.courier.id, number],
    );
    await n.b.mustAct(n.cookies.courier, number, "deliver");
  };

  test("ن20: دُفعت له في القديم، فيلتقي الخصم بحقها عند تسليمها", async () => {
    await n.open({ dues: [] });
    const id = await added("yes");
    expect((await add("yes")).statusCode).toBe(422);
    expect(await approveBoth(id)).toMatchObject({
      ...{ status: "done", amount: -55_000 },
      shipment: { cash: 60_000, fee: 5_000, wasPaid: "yes" },
    });
    expect(await due()).toBe(-55_000);
    // لا يُخصم من ماله قبل أن تنتهي شحنتها
    expect(await money()).toMatchObject({ owes: 0 });
    expect((await add("no")).statusCode).toBe(422);
    await deliver();
    expect(await due()).toBe(0);
    expect(await failures()).toEqual([]);
  });

  test("ن20: لا يُعرف هل دُفعت، فيقف مالها عند التسليم حتى تقرر الإدارة", async () => {
    await n.open({ dues: [] });
    await approveBoth(await added("unknown"));
    expect(await due()).toBe(0);
    await deliver();
    expect(await money()).toMatchObject({ held: 55_000 });
    const caseId = await caseOf("moved_paid");
    const paid = { decision: "was_paid", document: "وصل قبض 12" };
    expect((await decide(decider, caseId, paid)).statusCode).toBe(200);
    expect(await due()).toBe(0);
    expect(await money()).toMatchObject({ held: 0 });
    expect(await failures()).toEqual([]);
  });

  test("دُفعت وخُصمت ثم أُلغي تسليمها: ينتظرها خصمها، ولا يُسأل عنها ولا يُخصم مرتين", async () => {
    await n.open({ dues: [] });
    await approveBoth(await added("unknown"));
    await deliver();
    const paid = { decision: "was_paid", document: "وصل قبض 12" };
    expect((await decide(decider, await caseOf("moved_paid"), paid)).statusCode).toBe(200);
    const waits = async () =>
      (
        await rows(`select amount::int, waits_for from merchant_dues
          where old_number = 'Q-1' and void_at is null`)
      )[0];
    expect(await waits()).toEqual({ amount: -55_000, waits_for: null });

    const [{ number }] = await rows(
      "select number from shipments where old_number = 'Q-1' and status <> 'cancelled'",
    );
    const undone = await n.b.act(n.cookies.manager, number, "correct_delivery", { note: "خطأ" });
    expect(undone.statusCode, undone.body).toBe(200);
    expect(await waits()).toEqual({ amount: -55_000, waits_for: "shipment" });
    expect(await money()).toMatchObject({ owes: 0 });
    await deliver();
    expect(await caseOf("moved_paid")).toBeUndefined();
    expect(await waits()).toEqual({ amount: -55_000, waits_for: null });
    expect(await due()).toBe(0);
    expect(await failures()).toEqual([]);
  });

  test("قطعة أُضيفت ولم تُدفع عملٌ بعد النقل، فلا يُلغى", async () => {
    const id = await n.open({ dues: [] });
    await approveBoth(await added("no"));
    const res = await n.b.call(n.cookies.approver, "POST", `/api/openings/${id}/cancel`, {
      reason: "ملف قديم",
    });
    expect([res.statusCode, res.json().message]).toEqual([
      409,
      expect.stringContaining("أُضيفت شحنة"),
    ]);
  });

  test("بلا ورقة ينتظر أن يقول التاجر إنها له", async () => {
    await n.open({ dues: [] });
    const { id } = (await add("no")).json();
    expect(await approveBoth(id)).toMatchObject({ status: "waiting", needsMerchant: true });
    const [request] = (await page()).requests;
    expect(request).toMatchObject({ id, shipment: { oldNumber: "Q-1", wasPaid: false } });
  });
});

describe("نقد الإدارة العامة", () => {
  test("ن16 ون2: رحلة نقد من فرع لم ينتقل، ومصرف الإدارة", async () => {
    const { office } = n.people;
    const cash = (over: object) =>
      move(n.cookies.office, {
        ...{ kind: "office", reason: "رحلة نقد من البصرة", paper: "رحلة 8" },
        ...{ account: "cash_box", userId: office.id, fromBranchId: n.b.basra.id },
        ...{ amount: 2_000_000, ...over },
      });
    const total = async (kind: string) =>
      Number(
        (
          await rows(
            "select coalesce(sum(balance), 0) as sum from accounts where kind = $1 and branch_id is null",
            [kind],
          )
        )[0].sum,
      );
    // فرع يعمل على نظامنا يرسل نقده برحلة عادية
    expect((await cash({})).statusCode).toBe(422);
    await rows("update branches set stage = 'handover' where id = $1", [n.b.basra.id]);
    const { id } = (await cash({})).json();
    expect((await sign(n.cookies.office, id)).statusCode).toBe(403);
    expect((await sign(n.cookies.approver, id)).json()).toMatchObject({
      ...{ status: "done", cashPlace: expect.stringContaining("صندوق") },
    });
    expect(await total("cash_box")).toBe(2_000_000);
    expect(0 - (await total("opening_balance"))).toBe(2_000_000);
    const bank = await cash({ account: "bank", userId: null, fromBranchId: null, amount: 900_000 });
    await n.b.must(n.cookies.approver, "POST", `/api/opening-moves/${bank.json().id}/approve`);
    expect(await total("bank")).toBe(900_000);
    // ولا يخرج من صندوقه أكثر مما فيه
    const out = (await cash({ amount: -2_500_000 })).json();
    expect((await sign(n.cookies.approver, out.id)).statusCode).toBe(409);
    await n.b.must(n.cookies.approver, "POST", `/api/opening-moves/${out.id}/refuse`, {
      reason: "المبلغ خطأ",
    });
    expect(
      (
        await move(n.cookies.accountant, {
          kind: "office",
          reason: "محاولة من الفرع",
          paper: "1",
          account: "bank",
          userId: null,
          fromBranchId: null,
          amount: 1000,
        })
      ).statusCode,
    ).toBe(403);
    expect(await failures()).toEqual([]);
    await rows("update branches set stage = 'working' where id = $1", [n.b.basra.id]);
  });
});
