/** نقل فرع من النظام القديم، بحالات قاعدته (ن1 إلى ن27) كما كُتبت في المستند */
import type { LedgerCheckResult } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { putInBox } from "../../../test/money.ts";
import { createNight, LINE, type Night, SHOPS } from "../../../test/opening-night.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let n: Night;
const failures = async (): Promise<LedgerCheckResult[]> =>
  (await n.b.db.asSystem((tx) => checkLedger(tx, "2026-12-26"))).filter((r) => r.failures > 0);
const rows = async (sql: string, values: unknown[] = []) =>
  (await n.b.owner.query(sql, values)).rows;
const refusal = async (by: string, path: string, body?: object, method = "POST") => {
  const res = await n.b.call(by, method, `/api/openings/${path}`, body);
  return [res.statusCode, res.json().message ?? null];
};
const shipmentAt = async (old: string) =>
  (await rows("select * from shipments where old_number = $1 and status <> 'cancelled'", [old]))[0];

beforeAll(async () => {
  n = await createNight();
});
afterAll(() => n.b.close());

describe("فرع كامل", () => {
  let id: number;

  test("ن1: الملفات تُفحص ولا يدخل منها شيء، والحسابات تُنشأ من ملفها مرة", async () => {
    id = await n.start();
    const early = await n.upload(id, "dues", [
      { merchant: "101", oldNumber: "D-1", cash: 705_000, fee: 5_000, net: 700_000 },
    ]);
    expect(early.files[0]).toMatchObject({ rows: 1, refused: 1 });
    expect(await n.upload(id, "merchants", SHOPS)).toMatchObject({ newMerchants: 3 });
    const made = () => n.b.must(n.cookies.manager, "POST", `/api/openings/${id}/merchants`);
    expect(await made()).toEqual({ created: 3, refused: [], left: 0 });
    expect(await made()).toEqual({ created: 0, refused: [], left: 0 });
    // صار للتاجر حساب، فصح السطر الذي رُفض لغيابه
    expect((await n.get(id)).files.find(({ kind }) => kind === "dues")?.refused).toBe(0);
    expect(await rows("select 1 from merchant_dues")).toEqual([]);
    expect(await rows("select 1 from ledger_entries where kind = 'opening'")).toEqual([]);
  });

  test("ن1: مندوب غائب وصندوق ناقص، والمجموع كما في المستند", async () => {
    await n.upload(id, "dues", [
      { merchant: "101", oldNumber: "D-1", cash: 705_000, fee: 5_000, net: 700_000 },
      { merchant: "101", oldNumber: "D-2", cash: 505_000, fee: 5_000, net: 500_000, paper: "" },
      { merchant: "102", reason: "رصيد سابق", net: 850_000 },
      { merchant: "103", reason: "أجور راجع", net: -40_000 },
    ]);
    await n.upload(id, "shipments", [
      { oldNumber: "S-1", merchant: "101" },
      {
        oldNumber: "S-2",
        merchant: "102",
        place: "المندوب",
        courier: n.people.courier.phone,
        visits: 1,
      },
      {
        oldNumber: "S-3",
        merchant: "102",
        place: "الطريق إلى البصرة",
        courier: n.people.courier.phone,
      },
      {
        oldNumber: "S-4",
        merchant: "103",
        area: "الزبير",
        direction: "رجوع",
        returnFeeCharged: "نعم",
      },
    ]);
    const { absent } = n.people;
    await n.countBox(id, 1_480_000, 1_500_000);
    await n.step(
      "office",
      id,
      `counts/${absent.id}/booked`,
      { booked: 300_000, commission: 25_000, isCourier: true },
      "PUT",
    );
    for (const code of ["S-1", "S-4"]) await n.scan(code);
    expect(await n.scan("S-2", n.people.courier.id)).toMatchObject({
      result: "in_file",
      isAgain: false,
    });
    expect(await n.scan("S-2", n.people.courier.id)).toMatchObject({ isAgain: true });
    const now = await n.agree(id, { merchants: 2_010_000, held: 235_000 });
    expect(now.figures?.gaps).toEqual([]);
    await n.sign(id);
    const opened = await n.approve(id);
    expect(opened.status).toBe("approved");

    expect(await n.ledgerOf("merchant_due", { merchant: await n.merchantAt("101") })).toBe(
      -1_200_000,
    );
    expect(await n.ledgerOf("merchant_due", { merchant: await n.merchantAt("103") })).toBe(40_000);
    expect(await n.ledgerOf("cash_box", { user: n.people.accountant.id })).toBe(1_480_000);
    expect(await n.ledgerOf("difference", { user: n.people.accountant.id })).toBe(20_000);
    expect(await n.ledgerOf("difference", { user: absent.id })).toBe(300_000);
    expect(await n.ledgerOf("courier_commission", { user: absent.id })).toBe(-25_000);
    // دائن، فسالبه في المستند موجب هنا
    expect(await n.ledgerOf("opening_balance")).toBe(235_000);
    const shortages = await rows(
      "select value::int, held_by_id from cases where opening_id = $1 order by value",
      [id],
    );
    expect(shortages).toEqual([
      { value: 20_000, held_by_id: n.people.accountant.id },
      { value: 300_000, held_by_id: absent.id },
    ]);
    expect(await failures()).toEqual([]);
  });

  const outToday = () =>
    rows("select out_for_delivery as out, created from branch_days where branch_id = $1", [
      n.branchId,
    ]);
  test("ما كان مع مندوب يُحسب من خروج اليوم، فتسليمه لا يزيد نسبته على 100%", async () => {
    expect(await outToday()).toEqual([{ out: 1, created: 0 }]);
  });

  test("كل شحنة دخلت بمكانها ورقمها الجديد، ولم يخرج عنها إشعار", async () => {
    expect(await shipmentAt("S-1")).toMatchObject({
      status: "at_warehouse",
      direction: "forward",
      fee_source: "old_system",
      fee: "5000",
    });
    expect(await shipmentAt("S-2")).toMatchObject({
      status: "out_for_delivery",
      holder_user_id: n.people.courier.id,
      attempts: 2,
    });
    expect(await shipmentAt("S-4")).toMatchObject({ status: "at_warehouse", direction: "return" });
    const road = await shipmentAt("S-3");
    expect(road).toMatchObject({ status: "in_transit", next_branch_id: n.b.basra.id });
    const [trip] = await rows("select * from trips where id = $1", [road.trip_id]);
    expect(trip).toMatchObject({ status: "on_road", to_branch_id: n.b.basra.id });
    expect(await rows("select 1 from api_events")).toEqual([]);
    const { rows: branch } = await n.b.owner.query("select stage from branches where id = $1", [
      n.branchId,
    ]);
    expect(branch).toEqual([{ stage: "working" }]);
  });

  test("الرصيد القديم ينتظر جواب التاجر، وما عليه يُخصم من أول دفعة", async () => {
    const waits = await rows("select amount::int, waits_for from merchant_dues order by id");
    expect(waits).toEqual([
      { amount: 700_000, waits_for: "merchant" },
      { amount: 500_000, waits_for: "merchant" },
      { amount: 850_000, waits_for: "merchant" },
      { amount: -40_000, waits_for: null },
    ]);
  });

  test("ن13: تُلغى قبل العمل كأنها لم تكن، والإدارة وحدها تلغيها", async () => {
    const road = await shipmentAt("S-3");
    expect(await refusal(n.cookies.office, `${id}/cancel`, { reason: "ملف خطأ" })).toEqual([
      403,
      expect.anything(),
    ]);
    const cancelled = await n.step("approver", id, "cancel", { reason: "رُفع ملف الأسبوع الماضي" });
    expect(cancelled.status).toBe("cancelled");
    for (const kind of [
      "merchant_due",
      "cash_box",
      "difference",
      "courier_commission",
      "opening_balance",
    ]) {
      expect([kind, await n.ledgerOf(kind)]).toEqual([kind, 0]);
    }
    expect(await rows("select 1 from cases where closed_at is null")).toEqual([]);
    expect(await outToday()).toEqual([{ out: 0, created: 0 }]);
    expect(
      await rows("select distinct status from shipments where old_number is not null"),
    ).toEqual([{ status: "cancelled" }]);
    expect(await rows("select status from trips where id = $1", [road.trip_id])).toEqual([
      { status: "cancelled" },
    ]);
    // ملصقها الجديد عليها، والقطعة ما زالت تصل صاحبها من القديم
    const link = await n.b.app.inject({ url: `/api/track/${road.tracking_token}` });
    expect(link.json().title).toBe("طلبك ما زال في طريقه");
    expect(await failures()).toEqual([]);
  });
});

type Small = Parameters<Night["open"]>[0];
const prepare = (small: Small) => n.prepare(small);
const open = (small: Small) => n.open(small);
const cancel = (id: number) => n.step("approver", id, "cancel", { reason: "اختبار الإلغاء" });
const drop = (id: number) => n.b.must(n.cookies.approver, "DELETE", `/api/openings/${id}`);

describe("الملفات", () => {
  test("ن13: الملف نفسه يُرفع بعد الإلغاء بأرقامه، ولا يتكرر تاجر", async () => {
    const [before] = await rows("select count(*)::int as shops from merchants");
    const id = await open({ shipments: [{ oldNumber: "S-1", merchant: "101" }] });
    expect(await shipmentAt("S-1")).toMatchObject({ status: "at_warehouse" });
    expect(await rows("select count(*)::int as shops from merchants")).toEqual([before]);
    await cancel(id);
  });

  test("ن10: لكل سطر مرفوض سببه، ولا توقيع قبل أن تصح كلها", async () => {
    const id = await n.start();
    await n.upload(id, "merchants", SHOPS);
    const read = await n.upload(id, "shipments", [
      { oldNumber: "R-1", merchant: "101" },
      { oldNumber: "R-1", merchant: "101" },
      { oldNumber: "R-2", merchant: "999" },
      { oldNumber: "R-3", merchant: "101", area: "حي لا نعرفه" },
      { oldNumber: "R-4", merchant: "101", cash: "ستون" },
    ]);
    expect(read.files.find(({ kind }) => kind === "shipments")).toMatchObject({
      rows: 5,
      refused: 4,
    });
    const url = `/api/openings/${id}/rows?kind=shipments&only=refused`;
    const refused = await n.b.must<{ line: number; problem: string }[]>(
      n.cookies.accountant,
      "GET",
      url,
    );
    expect(refused.map(({ line, problem }) => [line, problem])).toEqual([
      [3, expect.stringContaining("أوله في السطر 2")],
      [4, expect.stringContaining("999")],
      [5, expect.stringContaining("حي لا نعرفه")],
      [6, expect.stringContaining("ستون")],
    ]);
    expect(await refusal(n.cookies.manager, `${id}/sign`, { nothingOnTheWay: true })).toEqual([
      409,
      expect.anything(),
    ]);
    // يفتحها من رفعها والإدارة. وكل سطر فيه هاتف زبون
    for (const by of [n.cookies.manager, n.cookies.store]) {
      expect((await n.b.call(by, "GET", url)).statusCode).toBe(403);
    }
    expect((await n.b.call(n.cookies.approver, "GET", url)).statusCode).toBe(200);
    expect((await n.b.call(n.b.cookies.manager, "GET", `/api/openings/${id}`)).statusCode).toBe(
      404,
    );
    await drop(id);
  });

  test("ن21: سطر لشحنة لا تزال مفتوحة", async () => {
    const id = await n.start();
    await n.upload(id, "merchants", SHOPS);
    await n.upload(id, "shipments", [{ oldNumber: "O-1", merchant: "101" }]);
    const refused = async (line: object) => {
      const read = await n.upload(id, "dues", [{ merchant: "101", ...line }]);
      return read.files.find(({ kind }) => kind === "dues")?.refused;
    };
    const about = { oldNumber: "O-1", cash: 60_000, fee: 5_000 };
    expect(await refused({ ...about, net: 55_000 })).toBe(1);
    expect(await refused({ ...about, net: -55_000 })).toBe(0);
    expect(await refused({ ...about, net: -55_000, paper: "" })).toBe(1);
    expect(await refused({ ...about, net: -50_000 })).toBe(1);
    expect(await refused({ reason: "رصيد سابق", net: 300_000 })).toBe(0);
    await drop(id);
  });

  test("ن11: رقم في ملفي فرعين، ولو رُفعا معاً", async () => {
    await n.b.owner.query("update branches set stage = 'handover' where id = $1", [n.b.mosul.id]);
    const other = await n.b.signIn(
      await n.b.addPerson("accountant", "branch", { branchId: n.b.mosul.id }),
    );
    const second = await n.b.must<{ id: number }>(other, "POST", "/api/openings", {
      branchId: n.b.mosul.id,
    });
    const first = await n.start();
    await n.upload(first, "merchants", SHOPS);
    const lines = [{ oldNumber: "T-1", merchant: "101" }];
    const sent = await Promise.all([
      n.send(first, "shipments", lines),
      n.send(second.id, "shipments", lines, other),
    ]);
    const files = sent.map((res) =>
      res.json().files.find((f: { kind: string }) => f.kind === "shipments"),
    );
    expect(files.map(({ refused }) => refused).toSorted()).toEqual([0, 1]);
    const [late] = await rows(
      "select problem from opening_rows where problem is not null and kind = 'shipments'",
    );
    expect(late.problem).toMatch(/مستعمل في ملف فرع (كربلاء|الموصل)/);
    await drop(first);
    await n.b.must(n.b.cookies.admin, "DELETE", `/api/openings/${second.id}`);
    await n.b.owner.query("update branches set stage = 'working' where id = $1", [n.b.mosul.id]);
  });
});

describe("ليلة النقل", () => {
  test("ن9: الغائب له قضية فقدان، وإذا كثر يتوقف النقل حتى قرار مكتوب", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({ oldNumber: `W-${i}`, merchant: "101" }));
    const id = await prepare({
      shipments: lines,
      scanned: [...lines.slice(2).map(({ oldNumber }) => oldNumber), "X-1"],
    });
    await n.agree(id, { merchants: 200_000, held: 200_000 });
    await n.sign(id);
    expect(await n.get(id)).toMatchObject({
      scans: { inFile: 60, scanned: 58, missing: 2, isolated: 1 },
    });
    expect(await refusal(n.cookies.approver, `${id}/approve`)).toEqual([
      409,
      expect.stringContaining("شحنتان"),
    ]);
    await n.step("approver", id, "missing", { reason: "في مخزن مغلق، تُجرد غداً" });
    await n.approve(id);
    const missing = await rows(
      `select s.old_number, c.held_by_name from cases c join shipments s on s.id = c.shipment_id
       where c.kind = 'missing' and c.closed_at is null order by 1`,
    );
    expect(missing).toEqual([
      { old_number: "W-0", held_by_name: "مخزن الفرع" },
      { old_number: "W-1", held_by_name: "مخزن الفرع" },
    ]);
    expect(await shipmentAt("X-1")).toBeUndefined();
    await cancel(id);
  });

  test("تدخل حيث مُسحت، ولو قال الملف غير ذلك", async () => {
    const id = await prepare({ shipments: [{ oldNumber: "E-1", merchant: "101" }], scanned: [] });
    const { store } = n.b.cookies;
    expect(await n.scan("e-1", null, store, n.b.basra.id)).toMatchObject({
      result: "in_file",
      recipientName: "أم حسين",
    });
    const unknown = { code: "NO-1", branchId: n.b.basra.id, courierId: null };
    expect((await n.b.call(store, "POST", "/api/opening-scans", unknown)).statusCode).toBe(404);
    await n.agree(id, { merchants: 200_000, held: 200_000 });
    await n.sign(id);
    await n.approve(id);
    expect(await shipmentAt("E-1")).toMatchObject({
      current_branch_id: n.b.basra.id,
      status: "at_warehouse",
    });
    await cancel(id);
  });

  test("كل طرف لا يرى رقم الآخر قبل أن يكتب رقمه", async () => {
    const id = await n.start();
    const { accountant } = n.people;
    await n.step("accountant", id, "count", { counted: 90_000 });
    const countSeenBy = async (by: Parameters<Night["get"]>[1]) => (await n.get(id, by)).counts[0];
    expect(await countSeenBy("store")).toMatchObject({ counted: null, isCounted: false });
    const wrong = await refusal(n.cookies.store, `${id}/counts/${accountant.id}/witness`, {
      counted: 80_000,
    });
    expect(wrong).toEqual([422, expect.not.stringContaining("90")]);
    await n.step("store", id, `counts/${accountant.id}/witness`, { counted: 90_000 });
    expect(await countSeenBy("office")).toMatchObject({ counted: null, isCounted: true });
    const booked = (value: number) =>
      refusal(n.cookies.office, `${id}/counts/${accountant.id}/booked`, { booked: value }, "PUT");
    expect((await booked(100_000))[0]).toBe(200);
    expect(await countSeenBy("office")).toMatchObject({ counted: null, booked: 100_000 });
    await n.step("office", id, "figures", { merchants: 0, held: 0, hasOwnRecords: true }, "PUT");
    expect(await countSeenBy("office")).toMatchObject({ counted: 90_000 });
    // رأى الفرق، فلا يكتب رقماً يخفيه
    expect((await booked(90_000))[0]).toBe(409);
    expect((await n.get(id, "manager")).figures).toBeNull();
    await drop(id);
  });

  test("ن19: تاجر وهمي يفضحه رقما الإدارة", async () => {
    const ghost = { merchant: "103", reason: "رصيد سابق", net: 5_000_000 };
    const id = await prepare({ dues: [LINE, ghost] });
    const now = await n.agree(id, { merchants: 200_000, held: 200_000 });
    expect(now.figures?.gaps.map(({ batch, office }) => batch - office)).toEqual([
      5_000_000, 5_000_000,
    ]);
    await n.sign(id);
    expect(await refusal(n.cookies.approver, `${id}/approve`)).toEqual([
      409,
      expect.stringContaining("فرقان"),
    ]);
    await drop(id);
  });

  test("ن12: من رفع أو وقّع أو طابق لا يوافق، وتغيير الملف يمحو التوقيع", async () => {
    const id = await prepare({});
    await n.agree(id, { merchants: 200_000, held: 200_000 });
    await n.sign(id);
    for (const column of ["signed_by", "figures_by"]) {
      const [was] = await rows(`select ${column} as id from openings where id = $1`, [id]);
      const swap = (to: string) =>
        n.b.owner.query(`update openings set ${column} = $1 where id = $2`, [to, id]);
      await swap(n.people.approver.id);
      expect((await refusal(n.cookies.approver, `${id}/approve`))[0]).toBe(403);
      await swap(was.id);
    }
    expect((await n.upload(id, "dues", [LINE])).signedByName).toBeNull();
    expect(await refusal(n.cookies.approver, `${id}/approve`)).toEqual([
      409,
      expect.stringContaining("يوقّع"),
    ]);
    await n.sign(id);

    // ن15: ضغطتان معاً تكتبانها مرة
    const both = await Promise.all([1, 2].map(() => refusal(n.cookies.approver, `${id}/approve`)));
    expect(both.map(([status]) => status).toSorted()).toEqual([200, 409]);
    expect(await n.ledgerOf("opening_balance")).toBe(200_000);
    await cancel(id);
  });

  test("ن15: خطأ في وسط الكتابة لا يترك منها شيئاً", async () => {
    const id = await prepare({ shipments: [{ oldNumber: "B-1", merchant: "101" }] });
    await n.agree(id, { merchants: 200_000, held: 200_000 });
    await n.sign(id);
    // رقم محجوز أخذته شحنة أخرى: تفشل آخر خطوة بعد أن كُتب المال
    await n.b.owner.query(
      "update opening_rows set number = (select min(number) from shipments) where old_number = 'B-1'",
    );
    expect((await refusal(n.cookies.approver, `${id}/approve`))[0]).toBe(500);
    expect(await n.ledgerOf("opening_balance")).toBe(0);
    expect((await n.get(id)).status).toBe("signed");
    await drop(id);
  });
});

describe("بعد الفتح", () => {
  const startOver = () => n.startOver();
  const onlyDue = async (old: string) =>
    (await rows("select * from merchant_dues where old_number = $1 and void_at is null", [old]))[0];
  const deliver = (number: string) => n.b.act(n.cookies.courier, number, "deliver");

  test("مُسحت والملف يقول سُلّمت: سطرها وحده يتوقف بقضية", async () => {
    const line = { merchant: "102", oldNumber: "H-1", cash: 50_000, fee: 5_000, net: 45_000 };
    const id = await n.start();
    await n.upload(id, "merchants", SHOPS);
    await n.upload(id, "shipments", []);
    // مُسحت قبل أن يُرفع سطرها، ثم حُكم عليها من جديد
    expect(await n.scan("H-1")).toMatchObject({ result: "unknown" });
    await n.upload(id, "dues", [LINE, line]);
    expect(await rows("select result from opening_scans where opening_id = $1", [id])).toEqual([
      { result: "delivered" },
    ]);
    await n.countBox(id, 0, 0);
    await n.agree(id, { merchants: 245_000, held: 245_000 });
    await n.sign(id);
    await n.approve(id);
    const { held_by_case_id } = await onlyDue("H-1");
    expect(
      await rows("select kind, value::int from cases where id = $1", [held_by_case_id]),
    ).toEqual([{ kind: "moved_delivered", value: 45_000 }]);
    expect((await onlyDue("P-1")).held_by_case_id).toBeNull();
    await cancel(id);
  });

  test("شحنة بين فرعين لم ينتقلا تبقى في القديم", async () => {
    const both = [n.b.najaf.id, n.b.basra.id];
    const wait = (isWaiting: boolean, ids: number[]) =>
      n.b.owner.query("update branches set stage = $1 where id = any($2)", [
        isWaiting ? "handover" : "working",
        ids,
      ]);
    await wait(true, both);
    await expect(n.b.create()).rejects.toThrow(/نظامهما القديم/);
    await wait(false, [n.b.najaf.id]);
    expect(await n.b.create()).toEqual(expect.any(String));
    await wait(false, both);
  });

  test("ن7 ون27: دُفعت قبل تسليمها فتنتظر شحنتها، ودين الموظف خارج المطابقة", async () => {
    const paid = { merchant: "101", oldNumber: "K-1", cash: 60_000, fee: 5_000, net: -55_000 };
    const id = await prepare({
      shipments: [
        { oldNumber: "K-1", merchant: "101", place: "المندوب", courier: n.people.courier.phone },
      ],
      dues: [LINE, paid],
      scanned: [],
    });
    const debt = {
      userId: n.people.absent.id,
      amount: 120_000,
      instalment: 20_000,
      reason: "سلفة",
      paper: "44",
    };
    await n.step("office", id, "debts", debt);
    await n.scan("K-1", n.people.courier.id);
    expect((await n.agree(id, { merchants: 145_000, held: 145_000 })).figures?.gaps).toEqual([]);
    await n.sign(id);
    await n.approve(id);
    expect(await n.ledgerOf("employee_debt", { user: n.people.absent.id })).toBe(120_000);
    expect(await rows("select stage, instalment::int, ground from charges")).toEqual([
      { stage: "instalments", instalment: 20_000, ground: "signed_debt" },
    ]);
    const waiting = async () =>
      (
        await rows(
          "select waits_for from merchant_dues where old_number = 'K-1' and void_at is null",
        )
      )[0].waits_for;
    expect(await waiting()).toBe("shipment");
    expect(await failures()).toEqual([]);

    const { number } = await shipmentAt("K-1");
    const done = await deliver(number);
    expect(done.statusCode).toBe(200);
    expect(await waiting()).toBeNull();
    const [{ sum }] = await rows(
      `select sum(amount)::int from merchant_dues where void_at is null
       and (old_number = 'K-1' or shipment_id = (select id from shipments where number = $1))`,
      [number],
    );
    expect(sum).toBe(0);
    expect(await failures()).toEqual([]);

    // ن14: عمل الفرع، فلا يُلغى النقل
    expect(await refusal(n.cookies.approver, `${id}/cancel`, { reason: "بعد العمل" })).toEqual([
      409,
      expect.stringContaining("شحنة"),
    ]);
    expect(
      (await n.b.call(n.cookies.accountant, "POST", "/api/openings", { branchId: n.branchId }))
        .statusCode,
    ).toBe(422);
  });

  test("دُفعت ولم يوقّع التاجر: يتوقف مالها عند تسليمها، وتبقى الملفات حتى تُغلق قضيتها", async () => {
    await startOver();
    const unsigned = { merchant: "102", oldNumber: "U-1", cash: 60_000, fee: 5_000, net: -55_000 };
    const id = await open({
      shipments: [{ oldNumber: "U-1", merchant: "102" }],
      dues: [],
      disputes: [unsigned],
      isCarried: true,
    });
    expect(await onlyDue("U-1")).toBeUndefined();
    const { number, id: shipmentId } = await shipmentAt("U-1");
    expect((await deliver(number)).statusCode).toBe(200);
    const [held] = await rows(
      `select d.amount::int, c.kind from merchant_dues d join cases c on c.id = d.held_by_case_id
       where d.shipment_id = $1`,
      [shipmentId],
    );
    expect(held).toEqual({ amount: 55_000, kind: "moved_paid" });

    // تبقى الملفات ما دامت لها قضية، ثم تُحذف بعد مدتها
    const old = "update openings set approved_at = now() - interval '91 days' where id = $1";
    await n.b.owner.query(old, [id]);
    const filesLeft = async () => {
      await n.b.app.background.runNow("old_opening_files");
      return (await rows("select 1 from opening_rows where opening_id = $1", [id])).length;
    };
    expect(await filesLeft()).toBeGreaterThan(0);
    await n.b.owner.query(
      "update cases set closed_at = now(), stage = 'closed', outcome = 'solved' where closed_at is null",
    );
    expect(await filesLeft()).toBe(0);
  });

  test("أجرة رجوع حُسبت في القديم لا تُخصم ثانية", async () => {
    await startOver();
    await n.b.must(n.b.cookies.admin, "PUT", "/api/work-rules", {
      branchId: null,
      rules: { returnFee: 1000 },
      daysOff: null,
    });
    const back = { merchant: "102", direction: "رجوع" };
    await open({
      shipments: [
        { ...back, oldNumber: "V-1", returnFeeCharged: "نعم" },
        { ...back, oldNumber: "V-2" },
      ],
    });
    const branch = { id: n.branchId };
    for (const code of ["V-1", "V-2"]) {
      await n.b.returnToMerchant(n.cookies.store, (await shipmentAt(code)).number, branch);
    }
    expect(await rows("select amount::int from merchant_dues where kind = 'return_fee'")).toEqual([
      { amount: -1000 },
    ]);
  });

  test("ن6: المنقولة تُسلّم بأجرتها القديمة، ولو تغيّر سعر التاجر", async () => {
    await startOver();
    const id = await open({
      dues: [],
      shipments: [{ oldNumber: "R-1", merchant: "101", cash: 60_000, fee: 4_000 }],
      isCarried: true,
    });
    const [{ price }] = await rows("select price::int from opening_rows where old_number = 'R-1'");
    expect(price).toBe(5_000);
    expect(await n.ledgerOf("opening_balance")).toBe(0);
    const { number } = await shipmentAt("R-1");
    expect((await deliver(number)).statusCode).toBe(200);
    const [{ commission }] = await rows(
      "select commission::int from merchant_dues where old_number = 'R-1' or shipment_id = (select id from shipments where number = $1)",
      [number],
    );
    const { id: courier } = n.people.courier;
    const merchant = await n.merchantAt("101");
    expect(commission).toBeGreaterThan(0);
    expect(await n.ledgerOf("courier_cash", { user: courier })).toBe(60_000);
    expect(await n.ledgerOf("merchant_due", { merchant })).toBe(-56_000);
    expect(await n.ledgerOf("courier_commission", { user: courier })).toBe(-commission);
    expect(await n.ledgerOf("fee_revenue")).toBe(-4_000);
    expect(await failures()).toEqual([]);
    expect((await n.get(id)).status).toBe("approved");
  });

  test("ن25: فرع عنده نقد من النظام الجديد لا يدخل منه في الدفعة شيء", async () => {
    await startOver();
    const { id: user } = n.people.accountant;
    await putInBox(n.b, user, n.branchId, 300_000);
    await open({ dues: [], box: { counted: 1_000_000, booked: 1_000_000 } });
    expect(await n.ledgerOf("cash_box", { user })).toBe(1_300_000);
    expect(await n.ledgerOf("opening_balance")).toBe(-1_000_000);
    expect(await failures()).toEqual([]);
  });

  test("ن14: التسليم والإلغاء معاً، ينجح واحد منهما وحده", async () => {
    await startOver();
    const id = await open({ shipments: [{ oldNumber: "C-1", merchant: "101" }], isCarried: true });
    const { number } = await shipmentAt("C-1");
    const [delivered, [status]] = await Promise.all([
      deliver(number),
      refusal(n.cookies.approver, `${id}/cancel`, { reason: "في اللحظة نفسها" }),
    ]);
    expect([delivered.statusCode === 200, status === 200].filter(Boolean)).toHaveLength(1);
  });
});
