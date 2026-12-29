/** ما يُحفظ مجموعاً للتقارير: الجواب نفسه قبل الجمع وبعده، وما بعد الجمع لا يضيع */
import type { EnteredReport, RepeatedReport, StaffReport } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { actorOf } from "../../../test/world.ts";

const DAYS = { from: "2026-03-02", to: "2026-03-04" };
let w: BranchWork;
let region: string;
let person: string;

/** كأنها أُضيفت في ذلك اليوم. سطر دخولها يحمل الوقت نفسه */
async function added(at: string, over: object = {}) {
  const number = await w.create(over);
  await w.owner.query("update shipments set created_at = $2 where number = $1", [number, at]);
  await w.owner.query(
    `update shipment_entries e set at = s.created_at from shipments s
     where s.id = e.shipment_id and s.number = $1`,
    [number],
  );
  return number;
}
const sum = () => w.app.background.runNow("report_sums");
const report = <Report>(cookie: string, name: string, query: object = {}) =>
  w.must<Report>(
    cookie,
    "GET",
    `/api/reports/${name}?${new URLSearchParams({ ...DAYS, ...query } as Record<string, string>)}`,
  );

beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  await added("2026-03-02 10:00+03");
  await added("2026-03-02 23:59+03", { merchantId: w.shop2 });
  // بعد منتصف الليل عندنا بدقيقة، وهو في الساعة العالمية من اليوم الذي قبله
  await added("2026-03-03 00:01+03", { recipientPhone: "07701112233" });
  await added("2026-03-04 12:00+03");
  await added("2026-03-05 00:00+03", { recipientPhone: "07701112233" });
  await w.owner.query(
    `update shipment_entries set source = 'app', user_id = null from shipments s
     where s.id = shipment_id and s.merchant_id = $1`,
    [w.shop2],
  );
  const { rows } = await w.owner.query<{ id: string }>(
    "select user_id as id from shipment_entries where user_id is not null limit 1",
  );
  person = rows[0]?.id ?? "";
});
afterAll(() => w.close());

/** كل ما يقرأ من المجموع، لكل نطاق، ومع كل ما يُختار منه */
async function everything() {
  const answers: unknown[] = [];
  for (const cookie of [w.cookies.admin, region, w.cookies.manager, w.cookies.mosulManager]) {
    for (const by of ["day", "who", "merchant", "branch"]) {
      for (const one of [
        {},
        { merchantId: w.shop },
        { enteredBy: person },
        { merchantId: w.shop, enteredBy: person },
        { from: "2026-03-03", to: "2026-03-03" },
        { to: "2026-12-31", from: "2026-12-01" },
      ])
        answers.push(await report<EnteredReport>(cookie, "entered", { by, ...one }));
    }
    answers.push(await report<StaffReport>(cookie, "staff"));
    answers.push(await report<RepeatedReport>(cookie, "repeated"));
    answers.push(await report<RepeatedReport>(cookie, "repeated", { to: "2026-03-05" }));
  }
  return answers;
}

test("الجواب واحد قبل الجمع وبعده، وبعد جمع ثانٍ", async () => {
  const before = await everything();
  const { total } = await report<EnteredReport>(w.cookies.admin, "entered");
  expect(total).toMatchObject({ total: 4, staff: 3, app: 1 });
  expect((await report<RepeatedReport>(w.cookies.admin, "repeated")).shipments).toBe(2);
  await sum();
  const { rows } = await w.owner.query("select sum(count)::int as n from entry_days");
  // كل شحنة مرتين: عند من أدخلها وعند تاجرها
  expect(rows).toEqual([{ n: 10 }]);
  expect(await everything()).toEqual(before);
  await sum();
  expect(await everything()).toEqual(before);
});

test("ما دخل بعد الجمع يظهر في لحظته، ثم يُجمع في دوره", async () => {
  await sum();
  const today = await report<EnteredReport>(w.cookies.admin, "entered", {
    from: "2026-03-02",
    to: "2026-05-30",
  });
  expect(today.total.total).toBe(5);
  await w.create({ recipientPhone: "07701112233" });
  const now = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const query = { from: now, to: now };
  expect((await report<EnteredReport>(w.cookies.admin, "entered", query)).total.total).toBe(1);
  await sum();
  expect((await report<EnteredReport>(w.cookies.admin, "entered", query)).total.total).toBe(1);
});

test("هاتف صُحح بعد الجمع: تتبدل مجموعة الزبون الأول ومجموعة الثاني", async () => {
  const phone = { recipientPhone: "07705550001" };
  const days = { from: "2026-04-01", to: "2026-04-05" };
  const numbers = [
    await added("2026-04-01 10:00+03", phone),
    await added("2026-04-02 10:00+03", phone),
    await added("2026-04-03 10:00+03", phone),
  ];
  const count = async () => {
    const { items } = await report<RepeatedReport>(w.cookies.admin, "repeated", days);
    return items.map(({ phone, count }) => [phone.slice(-1), count]);
  };
  const edit = (number: string | undefined, recipientPhone: string) =>
    w.owner.query("update shipments set recipient_phone = $2 where number = $1", [
      number,
      recipientPhone,
    ]);
  // يُجمع الماضي كله من جديد: ما أُضيف هنا أقدم مما جُمع
  await w.owner.query("delete from repeat_orders; delete from report_sums");
  await w.owner.query("delete from entry_days");
  await sum();
  expect(await count()).toEqual([["1", 3]]);
  // الوسطى لزبون آخر: الأولى والأخيرة يبقيان معاً
  await edit(numbers[1], "07705550002");
  expect(await count()).toEqual([["1", 2]]);
  // وصارت الأولى معها
  await edit(numbers[0], "07705550002");
  expect(await count()).toEqual([["2", 2]]);
  await edit(numbers[2], "07705550002");
  expect(await count()).toEqual([["2", 3]]);
  await edit(numbers[2], "07705550003");
  await edit(numbers[1], "07705550001");
  expect(await count()).toEqual([]);
});

test("لا يجمع إلا المهمة، ولا يرى أحد مجموع فرع غيره", async () => {
  await sum();
  const seen = (role: string, branchId: number) =>
    w.db.asActor(actorOf(role, w.people.courier.id, { branchId }), async (tx) => {
      const { rows } = await tx.execute<{ n: number }>("select count(*)::int as n from entry_days");
      return rows[0]?.n;
    });
  expect(await seen("branch_manager", w.najaf.id)).toBeGreaterThan(0);
  expect(await seen("branch_manager", w.basra.id)).toBe(0);
  expect(await seen("courier", w.najaf.id)).toBe(0);
  await expect(
    w.db.asActor(actorOf("branch_manager", w.people.courier.id, { branchId: w.najaf.id }), (tx) =>
      tx.execute("select sum_reports()"),
    ),
  ).rejects.toThrow();
});
