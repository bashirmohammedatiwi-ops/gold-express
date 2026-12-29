/** كشف الشركة بما عندنا: النتيجة والسبب والمتابعة، ولا دينار يتحرك إلا بالتسوية */
import { randomUUID } from "node:crypto";
import {
  addDays,
  type CarrierFile,
  isoDayOf,
  type ReconcileReceived,
  type ReconcileRow,
  type Reconciliation,
  type ReconciliationFile,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../../test/branch-work.ts";
import { fakeCompany, giveTo, startCarrier } from "../../../../test/carrier.ts";
import { ORIGIN } from "../../../../test/world.ts";
import { checkLedger } from "../../ledger-checks/nightly.ts";

let b: BranchWork;
let id: number;
let desk: string;
beforeAll(async () => {
  b = await createBranchWork();
  id = await startCarrier(b, "manual");
  desk = await b.signIn(await b.addPerson("accountant", "company"));
});
afterAll(() => b.close());

const TODAY = isoDayOf(new Date());
const PERIOD = { from: addDays(TODAY, -6), to: TODAY };

async function held(...over: object[]): Promise<string[]> {
  const numbers: string[] = [];
  for (const one of over.length > 0 ? over : [{}]) numbers.push(await b.stored(one));
  await giveTo(b, id, ...numbers);
  return numbers;
}
const say = (number: string, meaning: string, over: object = {}) =>
  b.must(b.cookies.manager, "POST", `/api/carriers/${id}/results`, {
    ...{ requestId: randomUUID(), number, meaning, reason: null, postponedTo: null },
    ...{ amount: null, note: null, ...over },
  });
const back = (code: string) =>
  b.must(b.cookies.store, "POST", `/api/carriers/${id}/returns`, {
    ...{ branchId: b.basra.id, code },
  });

const HEADERS = ["رقم الوصل", "الحالة", "المبلغ", "أجور التوصيل"];
const csv = (rows: (string | number)[][], headers = HEADERS) =>
  Buffer.from([headers, ...rows].map((cells) => cells.join(",")).join("\n"));
function send(
  file: Buffer,
  { cookie = desk, carrier = id, ...over }: Record<string, unknown> & { cookie?: string } = {},
) {
  const query = new URLSearchParams({
    ...{ ...PERIOD, name: "كشف.csv", requestId: randomUUID() },
    ...(over as Record<string, string>),
  });
  return b.app.inject({
    ...{ method: "POST", url: `/api/carriers/${carrier}/reconciliations?${query}` },
    ...{ cookies: { dahab_session: cookie }, payload: file },
    headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
  });
}
async function reconcile(rows: (string | number)[][], over: object = {}): Promise<number> {
  const res = await send(csv(rows), over as Record<string, string>);
  const got = res.json() as ReconcileReceived;
  if (res.statusCode !== 200 || got.id === null) throw new Error(res.body);
  return got.id;
}
const fileOf = (one: number, cookie = desk) =>
  b.must<ReconciliationFile>(cookie, "GET", `/api/carrier-reconciliations/${one}`);
const rowsOf = async (one: number, view = "all") =>
  (
    await b.must<{ items: ReconcileRow[] }>(
      ...[desk, "GET", `/api/carrier-reconciliations/${one}/rows?view=${view}`],
    )
  ).items;
const rowOf = async (one: number, number: string): Promise<ReconcileRow> => {
  const row = (await rowsOf(one)).find((any) => any.number === number);
  if (!row) throw new Error(`${number} is not in reconciliation ${one}`);
  return row;
};
const step = (row: ReconcileRow, over: object, cookie = desk) =>
  b.call(cookie, "POST", `/api/carrier-reconciliation-rows/${row.id}/step`, {
    ...{ was: row.step, step: "asked", note: null, ...over },
  });
const carrier = () => b.must<CarrierFile>(b.cookies.admin, "GET", `/api/carriers/${id}`);
const linesInLedger = async () =>
  (await b.owner.query("select count(*)::int as n from ledger_lines")).rows[0].n as number;

describe("النتيجة", () => {
  test("لكل شحنة نتيجتها وسببها، والمال لا يتحرك", async () => {
    const [same, less, dear, silent, gone, returned, unread] = await held(
      ...[{}, {}, {}, {}, {}, {}, {}],
    );
    if (!same || !less || !dear || !silent || !gone || !returned || !unread) throw new Error();
    for (const number of [same, less, dear, gone, unread]) await say(number, "delivered");
    await say(returned, "returned");
    await back(returned);
    const listed = await b.stored();
    await b.must(b.cookies.store, "POST", `/api/carriers/${id}/scan`, {
      ...{ branchId: b.basra.id, code: listed },
    });
    const ours = await b.create();
    const before = { money: (await carrier()).money, ledger: await linesInLedger() };

    const one = await reconcile([
      [same, "واصل", 50_000, 4000],
      [less, "واصل", 45_000, 4000],
      [dear, "واصل", 50_000, 6000],
      [silent, "واصل", 50_000, 4000],
      [returned, "راجع", 50_000, 1000],
      [unread, "بحوزة الفرع الأم", 50_000, 4000],
      [listed, "واصل", 50_000, 4000],
      [ours, "واصل", 50_000, 4000],
      [99_999_999, "واصل", 50_000, 4000],
      [same, "واصل", 50_000, 4000],
    ]);
    const results = (await rowsOf(one)).map(({ number, outcome, differs, reasons }) => ({
      ...{ number, outcome, differs, reasons },
    }));
    const none: string[] = [];
    expect(results).toEqual([
      { number: same, outcome: "matched", differs: none, reasons: none },
      { number: less, outcome: "different", differs: ["amount"], reasons: ["other_amount"] },
      { number: dear, outcome: "different", differs: ["fee"], reasons: ["other_zone"] },
      { number: silent, outcome: "different", differs: ["state"], reasons: ["not_heard"] },
      { number: returned, outcome: "matched", differs: none, reasons: none },
      { number: unread, outcome: "different", differs: ["state"], reasons: ["unknown_word"] },
      { number: listed, outcome: "missing_here", differs: none, reasons: ["not_given_yet"] },
      { number: ours, outcome: "missing_here", differs: none, reasons: ["not_given"] },
      { number: "99999999", outcome: "missing_here", differs: none, reasons: ["unknown_number"] },
      { number: same, outcome: "missing_here", differs: none, reasons: ["repeated"] },
      { number: gone, outcome: "missing_there", differs: none, reasons: ["by_staff"] },
    ]);
    expect(await fileOf(one)).toMatchObject({
      ...{ matched: 2, different: 4, missingHere: 4, missingThere: 1, waiting: 9 },
      // قبضت ما سُلّم وحده، ومبلغ الراجع في عموده ليس مقبوضاً
      ours: { cash: 250_000, fee: 21_000 },
      ...{ fileName: "كشف.csv", isTheirs: false, can: { follow: true } },
    });
    expect({ money: (await carrier()).money, ledger: await linesInLedger() }).toEqual(before);
  });

  test("كلمة لا نعرفها يُحدد معناها مرة، ثم تُعاد المطابقة ويبقى ما كُتب على الفروق", async () => {
    const [first, second] = await held({}, {});
    if (!first || !second) throw new Error();
    await say(first, "delivered");
    const one = await reconcile([
      [first, "بيد الزبون", 50_000, 4000],
      [second, "بيد الزبون", 50_000, 4000],
    ]);
    expect((await rowOf(one, first)).reasons).toEqual(["unknown_word"]);
    expect((await step(await rowOf(one, second), { note: "اتصلت بهم" })).statusCode).toBe(200);
    await b.must(b.cookies.admin, "PUT", `/api/carriers/${id}/statuses`, {
      statuses: [{ code: "بيد الزبون", meaning: "delivered", reason: null }],
    });
    const again = `/api/carrier-reconciliations/${one}/again`;
    // اثنان ضغطا معاً
    await Promise.all([b.must(desk, "POST", again), b.must(desk, "POST", again)]);
    expect(await rowOf(one, first)).toMatchObject({ outcome: "matched", reasons: [] });
    expect(await rowOf(one, second)).toMatchObject({
      ...{ reasons: ["not_heard"], step: "asked", note: "اتصلت بهم" },
    });
    // سُجل ما حدث، فصارت متطابقة. وما عندنا وحدنا سطر واحد ولو أُعيدت مرات
    await say(second, "delivered");
    await b.must(desk, "POST", again);
    expect((await rowOf(one, second)).outcome).toBe("matched");
    const absent = (await rowsOf(one, "missing_there")).map(({ number }) => number);
    expect(new Set(absent).size).toBe(absent.length);
  });

  test("ما زال عندها يُسأل عنه إذا قالت إن كشفها يحمله، ورقمها يغني عن رقمنا", async () => {
    const [there, hers] = await held({}, {});
    if (!there || !hers) throw new Error();
    await b.owner.query(
      `update carrier_parcels set number = 'CO-77' where shipment_id =
         (select id from shipments where number = $1)`,
      [hers],
    );
    const ended = await reconcile([["CO-77", "قيد التوصيل", 50_000, ""]]);
    expect((await rowsOf(ended)).some(({ number }) => number === there)).toBe(false);
    const all = await reconcile([["CO-77", "قيد التوصيل", 50_000, ""]], { covers: "all" });
    expect(await rowOf(all, hers)).toMatchObject({ outcome: "matched", theirNumber: "CO-77" });
    expect(await rowOf(all, there)).toMatchObject({
      ...{ outcome: "missing_there", reasons: ["still_there"], ours: { state: "open" } },
    });
  });

  test("أعمدة لا نعرفها يختارها من رفع الملف مرة، وتُحفظ للشركة", async () => {
    const [number] = await held();
    if (!number) throw new Error();
    await say(number, "delivered");
    const headers = ["كود", "وصل القبض", "حصتنا"];
    const file = csv([[number, 50_000, 4000]], headers);
    const asked = (await send(file)).json() as ReconcileReceived;
    expect(asked).toEqual({ id: null, headers, columns: {} });
    const columns = JSON.stringify({ number: 0, cash: 1, fee: 2 });
    const { id: one } = (await send(file, { columns })).json() as ReconcileReceived;
    expect((await rowOf(one ?? 0, number)).outcome).toBe("matched");
    expect(((await send(file)).json() as ReconcileReceived).id).not.toBeNull();
  });
});

describe("المتابعة", () => {
  test("الضغط مرتين مطابقة واحدة، ومن سبقه غيره إلى الفرق يراه أولاً", async () => {
    const [number] = await held();
    if (!number) throw new Error();
    const requestId = randomUUID();
    const rows = [[number, "واصل", 50_000, 4000]];
    const [one, two] = await Promise.all([
      reconcile(rows, { requestId }),
      reconcile(rows, { requestId }),
    ]);
    expect(one).toBe(two);
    const row = await rowOf(one, number);
    const answers = await Promise.all([
      step(row, { step: "asked" }),
      step(row, { step: "ours", note: "لا إثبات عندهم" }),
    ]);
    expect(answers.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    const now = await rowOf(one, number);
    // الصحيح عندها يحتاج كلمة: ماذا فُعل
    const bare = await step(now, { step: "theirs" });
    expect(bare.json().fields.note).toBeDefined();
    const waiting = (await fileOf(one)).waiting;
    expect((await step(now, { step: "theirs", note: "سجّلنا تسليمها" })).statusCode).toBe(200);
    expect((await fileOf(one)).waiting).toBe(waiting - (now.step === "ours" ? 0 : 1));
  });

  test("مبلغ مختلف يقف حتى يُحسم من حسابها، ثم يُسوّى كما كان", async () => {
    const [number] = await held();
    if (!number) throw new Error();
    await say(number, "delivered");
    const one = await reconcile([[number, "واصل", 45_000, 4000]]);
    const row = await rowOf(one, number);
    expect(row.canHold).toBe(true);
    const before = await carrier();
    const hold = () =>
      b.call(desk, "POST", `/api/carrier-reconciliation-rows/${row.id}/hold`, { note: null });
    const held2 = await Promise.all([hold(), hold()]);
    expect(held2.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    expect(await rowOf(one, number)).toMatchObject({ reasons: ["on_hold"], canHold: false });
    const after = await carrier();
    expect(after.disputedLines).toBe(before.disputedLines + 1);
    expect(after.net).toBe((before.net ?? 0) - 46_000);
    const { items } = await b.must<{ items: { id: number; number: string }[] }>(
      ...[desk, "GET", `/api/carriers/${id}/lines?filter=disputed`],
    );
    const line = items.find((any) => any.number === number);
    await b.must(b.cookies.admin, "POST", `/api/carrier-lines/${line?.id}/decide`, {
      ...{ verdict: "ours", note: "أثبتنا المبلغ" },
    });
    await b.must(desk, "POST", `/api/carrier-reconciliations/${one}/again`);
    expect((await rowOf(one, number)).reasons).toEqual(["decided"]);
    const failed = (await b.db.asSystem((tx) => checkLedger(tx, "2099-01-01"))).filter(
      ({ failures }) => failures > 0,
    );
    expect(failed).toEqual([]);
  });

  test("ملف لا يُقرأ يعود بسببه: مبلغ غير واضح، وفترة مقلوبة أو طويلة، وفارغ", async () => {
    const why = async (file: Buffer, over: Record<string, string> = {}) =>
      (await send(file, over)).json().fields as Record<string, string>;
    expect((await why(csv([["1", "واصل", "خمسون", ""]]))).file).toContain("السطر 2");
    expect((await why(csv([]))).file).toBeDefined();
    const row = csv([["1", "واصل", 5000, ""]]);
    expect((await why(row, { from: TODAY, to: addDays(TODAY, -1) })).to).toBeDefined();
    expect((await why(row, { from: addDays(TODAY, -200) })).from).toBeDefined();
  });

  test("لمن يحاسب الشركات من الإدارة وحده. الفرع ومن ليس له عمل فيها لا يفتحها", async () => {
    const [number] = await held();
    const one = await reconcile([[number ?? "", "واصل", 50_000, 4000]]);
    const branch = await b.signIn(
      await b.addPerson("accountant", "branch", { branchId: b.basra.id }),
    );
    const row = await rowOf(one, number ?? "");
    for (const cookie of [branch, b.cookies.store, b.cookies.courier]) {
      const url = `/api/carrier-reconciliations/${one}`;
      expect((await b.call(cookie, "GET", url)).statusCode).toBe(403);
      expect((await b.call(cookie, "GET", `${url}/rows`)).statusCode).toBe(403);
      expect((await b.call(cookie, "POST", `${url}/again`)).statusCode).toBe(403);
      expect((await step(row, {}, cookie)).statusCode).toBe(403);
      expect((await send(csv([]), { cookie })).statusCode).toBe(403);
    }
    // من يقرأ المال ولا يحاسب يراها ولا يكتب
    const auditor = await b.signIn(await b.addPerson("auditor", "company"));
    expect((await fileOf(one, auditor)).can.follow).toBe(false);
    expect((await step(row, {}, auditor)).statusCode).toBe(403);
    const { items } = await b.must<{ items: Reconciliation[] }>(
      ...[auditor, "GET", `/api/carriers/${id}/reconciliations`],
    );
    expect(items[0]).toMatchObject({ id: one, carrierId: id });
    // ملف الشركة يقول ما بقي في آخر مطابقة لمن يرى حسابها، ولا يقول للفرع شيئاً
    const { waiting } = await fileOf(one);
    const seenBy = (cookie: string) => b.must<CarrierFile>(cookie, "GET", `/api/carriers/${id}`);
    expect(await seenBy(auditor)).toMatchObject({
      reconciling: { last: { id: one, waiting }, answered: 0 },
      can: { reconcile: false },
    });
    expect((await seenBy(desk)).can.reconcile).toBe(true);
    expect((await seenBy(b.cookies.store)).reconciling).toBeNull();
  });
});

describe("من نظام الشركة", () => {
  test("نقرأ كشفها منه، وما لم تذكره نسأل عنه، والنظام المتعطل يُقال سببه", async () => {
    const company = await fakeCompany();
    const linked = await startCarrier(b, "api", company.link());
    const numbers = [await b.stored(), await b.stored(), await b.stored()];
    await giveTo(b, linked, ...numbers);
    await b.app.background.runNow("carrier_send");
    const [same = "", cheaper = "", unheard = ""] = numbers;
    company.change(same, { status: "delivered" });
    company.change(cheaper, { status: "delivered" });
    await b.app.background.runNow("carrier_news");
    company.change(cheaper, { cod_amount: 40_000, fee: 9000 }, false);
    company.change(unheard, { status: "returned" }, false);
    const ask = () =>
      b.call(desk, "POST", `/api/carriers/${linked}/reconciliations/system`, {
        ...{ ...PERIOD, covers: "ended", requestId: randomUUID() },
      });
    const res = await ask();
    expect(res.statusCode).toBe(201);
    const one = res.json().id as number;
    const theirNumber = company.of(same).number;
    expect(await rowOf(one, same)).toMatchObject({ outcome: "matched", theirNumber });
    expect((await rowOf(one, cheaper)).reasons).toEqual(["other_amount", "other_fee"]);
    expect((await rowOf(one, unheard)).reasons).toEqual(["not_heard"]);
    company.state.isDown = true;
    expect((await ask()).statusCode).toBe(502);
    await company.close();
    const manual = await b.call(desk, "POST", `/api/carriers/${id}/reconciliations/system`, {
      ...{ ...PERIOD, covers: "ended", requestId: randomUUID() },
    });
    expect(manual.json().code).toBe("no_system");
  });
});
