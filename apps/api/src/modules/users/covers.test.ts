import type {
  AuditList,
  CashStop,
  Cover,
  CoverList,
  Me,
  Role,
  Shipment,
  ShipmentList,
  Work,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { putInBox, resetMoney } from "../../../test/money.ts";
import { ORIGIN, type Person } from "../../../test/world.ts";

let w: BranchWork;
let admin: string;
let regionManager: string;
/** محاسب النجف، ويغطي البصرة */
let person: Person;
let cookie: string;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  regionManager = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
});
beforeEach(async () => {
  await resetMoney(w);
  person = await w.addPerson("support", "branch", { branchId: w.najaf.id });
  cookie = await w.signIn(person);
});
afterAll(() => w.close());

const week = (over: object = {}) => ({
  userId: person.id,
  role: "accountant",
  branchIds: [w.basra.id],
  startsOn: inDays(0),
  endsOn: inDays(6),
  reason: "إجازة محاسب البصرة",
  ...over,
});
const give = (over: object = {}, by = regionManager) =>
  w.call(by, "POST", "/api/covers", week(over));
const given = async (over: object = {}, by = regionManager): Promise<Cover> => {
  const res = await give(over, by);
  expect(res.statusCode, res.body).toBe(201);
  const [cover] = res.json<Cover[]>();
  if (!cover) throw new Error("no cover");
  return cover;
};
const switchTo = (coverId: number | null, as = cookie) =>
  w.call(as, "PUT", "/api/auth/work", { coverId });
const start = async (coverId: number | null) => {
  const res = await switchTo(coverId);
  expect(res.statusCode, res.body).toBe(200);
};
const me = () => w.must<Me>(cookie, "GET", "/api/auth/me");
const end = (id: number, by = regionManager) =>
  w.call(by, "POST", `/api/covers/${id}/end`, { reason: "رجع المحاسب" });
/** كأن الأيام مرت: اليوم في القاعدة هو نفسه، فتتأخر التغطية بدله */
const passDays = (id: number, days: number) =>
  w.owner.query(
    `update branch_covers set starts_on = starts_on - $2::int, ends_on = ends_on - $2::int where id = $1`,
    [id, days],
  );

describe("يعمل في فرع آخر بدور واحد ومكان واحد", () => {
  test("ينتقل بنفسه، فيصير كله في الفرع المغطى، ثم يرجع", async () => {
    const najaf = await w.create({ governorate: "najaf", areaId: null });
    const basra = await w.stored();
    const cover = await given();
    expect(await me()).toMatchObject({ user: { role: "support" }, cover: null });
    await start(cover.id);
    expect(await me()).toMatchObject({
      user: { role: "accountant", scope: "branch", branchId: w.basra.id, branchName: "البصرة" },
      cover: { id: cover.id, endsOn: inDays(6) },
    });
    // يرى ما في البصرة وحدها. لا يجتمع له الفرعان
    const seen = async () =>
      (await w.must<ShipmentList>(cookie, "GET", "/api/shipments")).items.map((s) => s.number);
    expect(await seen()).toContain(basra);
    expect((await w.call(cookie, "GET", `/api/shipments/${najaf}`)).statusCode).toBe(404);
    // ولا صلاحية من دوره الأول: المحاسب لا يعمل على التذاكر
    expect((await w.call(cookie, "GET", "/api/tickets")).statusCode).toBe(403);
    await putInBox(w, person.id, w.basra.id, 10_000);
    expect((await w.call(cookie, "GET", "/api/box-checks")).statusCode).toBe(200);

    await start(null);
    expect(await me()).toMatchObject({ user: { role: "support", branchId: w.najaf.id } });
    expect((await w.call(cookie, "GET", `/api/shipments/${najaf}`)).statusCode).toBe(200);
    expect((await w.call(cookie, "GET", "/api/box-checks")).statusCode).toBe(403);
  });

  test("القاعدة نفسها تحصره: لا صف من فرعه الأول وهو يغطي", async () => {
    await w.create({ governorate: "najaf", areaId: null });
    const cover = await given({ role: "branch_manager" }, admin);
    await start(cover.id);
    const staff = await w.must<{ items: { branchId: number }[] }>(cookie, "GET", "/api/users");
    expect(new Set(staff.items.map(({ branchId }) => branchId))).toEqual(new Set([w.basra.id]));
  });

  test("يغطي فرعين، ويختار أحدهما كل مرة", async () => {
    const res = await give({ branchIds: [w.basra.id, w.najaf.id] });
    const [basra, najaf] = res.json<Cover[]>();
    const work = await w.must<Work>(cookie, "GET", "/api/auth/work");
    expect(work).toMatchObject({
      home: { place: "النجف" },
      coverId: null,
      covers: [
        { branchName: "البصرة", isLive: true, handlesCash: true },
        { branchName: "النجف", isLive: true },
      ],
    });
    await start(basra?.id ?? 0);
    await start(najaf?.id ?? 0);
    expect((await me()).user).toMatchObject({ role: "accountant", branchId: w.najaf.id });
  });

  test("ما كُتب لفرع لا يُنفذ في غيره", async () => {
    const cover = await given();
    const as = (work: string, method: "GET" | "POST" = "GET") =>
      w.app.inject({
        method,
        url: method === "GET" ? "/api/shipments" : "/api/box-checks",
        headers: { origin: ORIGIN, "x-dahab-work": work },
        cookies: { dahab_session: cookie },
        ...(method === "POST" && { payload: { notes: {} } }),
      });
    expect((await as("home")).statusCode).toBe(200);
    await start(cover.id);
    // نافذة ثانية ما زالت تظن أنه في عمله
    expect((await as("home")).json()).toMatchObject({ code: "work_changed" });
    expect((await as(String(cover.id))).statusCode).toBe(200);
    // انتهت وهو يكتب: يُرفض، ولا يُنفذ باسم عمله الأول
    await end(cover.id);
    expect((await as(String(cover.id), "POST")).json()).toMatchObject({ code: "work_changed" });
    expect((await w.call(cookie, "GET", "/api/shipments")).statusCode).toBe(409);
    expect(await me()).toMatchObject({ user: { role: "support" }, cover: null });
    expect((await as("home")).statusCode).toBe(200);
    await start(null);
    expect((await w.call(cookie, "GET", "/api/shipments")).statusCode).toBe(200);
  });

  test("دور يلزمه التحقق بخطوتين لا يُفتح قبل تفعيله", async () => {
    const plain = await w.addPerson(
      "operations",
      "branch",
      { branchId: w.najaf.id },
      { mfaEnabledAt: null },
    );
    const [cover] = (await give({ userId: plain.id })).json<Cover[]>();
    const its = await w.passwordOnly(plain.phone);
    expect((await switchTo(cover?.id ?? 0, its)).json()).toMatchObject({ code: "needs_mfa" });
  });
});

describe("تنتهي وحدها أو بيد من أعطاها", () => {
  test("التغطيات التي تنتهي اليوم أو غدًا بتوقيت بغداد سارية وضمن النطاق فقط", async () => {
    const url = `/api/covers?state=ending&userId=${person.id}`;
    const list = async (actor: string, extra = "") =>
      (await w.must<CoverList>(actor, "GET", url + extra)).items;
    const today = await given({ endsOn: inDays(0) });
    await given({ startsOn: inDays(1), endsOn: inDays(1) });
    const tomorrow = await given({ branchIds: [w.najaf.id], endsOn: inDays(1) });
    const later = await given({ branchIds: [w.mosul.id], endsOn: inDays(2) }, admin);
    expect(await list(admin)).toMatchObject([
      { id: tomorrow.id, state: "live" },
      { id: today.id, state: "live" },
    ]);
    expect(await list(admin, `&branchId=${w.basra.id}`)).toMatchObject([{ id: today.id }]);
    expect(await list(admin, `&cursor=${tomorrow.id}`)).toMatchObject([{ id: today.id }]);
    expect(await list(w.cookies.manager)).toMatchObject([{ id: today.id }]);
    expect(await list(w.cookies.mosulManager)).toEqual([]);
    expect((await w.call(cookie, "GET", url)).statusCode).toBe(403);
    expect((await end(today.id)).statusCode).toBe(200);
    await passDays(tomorrow.id, 2);
    expect(await list(admin)).toEqual([]);
    expect(
      (await w.must<CoverList>(admin, "GET", `/api/covers?state=live&userId=${person.id}`)).items,
    ).toMatchObject([{ id: later.id }]);
  });

  test("ملف التغطيات القريبة يحترم الموعد ونطاق مدير الفرع", async () => {
    const today = await given({ endsOn: inDays(0), reason: "تغطية سارية لليوم فقط" });
    const coming = await given({
      startsOn: inDays(1),
      endsOn: inDays(1),
      reason: "تغطية تبدأ غدًا",
    });
    const elsewhere = await given({
      branchIds: [w.najaf.id],
      endsOn: inDays(0),
      reason: "تغطية خارج البصرة",
    });
    const file = await w.call(
      w.cookies.manager,
      "GET",
      "/api/exports/covers?format=xlsx&state=ending",
    );
    expect(file.statusCode).toBe(200);
    const [sheet] = await readXlsx(file.rawPayload);
    const cells = sheet?.data.flat();
    expect(cells).toContain(today.reason);
    expect(cells).not.toContain(coming.reason);
    expect(cells).not.toContain(elsewhere.reason);
  });

  test("بعد منتصف ليل آخر يوم لا تعمل، وقبل أول يوم لا تبدأ", async () => {
    const cover = await given({ endsOn: inDays(0) });
    await start(cover.id);
    expect((await me()).cover).toMatchObject({ endsOn: inDays(0) });
    await passDays(cover.id, 1);
    expect((await me()).cover).toBeNull();
    expect((await switchTo(cover.id)).json()).toMatchObject({ code: "cover_ended" });
    const later = await given({ startsOn: inDays(1), endsOn: inDays(2) });
    expect(later.state).toBe("coming");
    expect((await switchTo(later.id)).json()).toMatchObject({ code: "cover_ended" });
  });

  test("إيقاف صاحبها ينهيها، ولا ترجع إذا أُعيد", async () => {
    const cover = await given();
    await w.must(admin, "PATCH", `/api/users/${person.id}`, { isActive: false });
    expect((await w.call(cookie, "GET", "/api/auth/me")).statusCode).toBe(401);
    await w.must(admin, "PATCH", `/api/users/${person.id}`, { isActive: true });
    cookie = await w.signIn(person);
    expect((await switchTo(cover.id)).json()).toMatchObject({ code: "cover_ended" });
    const [now] = (await w.must<CoverList>(admin, "GET", `/api/covers?userId=${person.id}`)).items;
    expect(now).toMatchObject({ state: "past", endReason: "أُوقف حسابه" });
  });

  test("إيقاف الفرع المغطى يوقفها", async () => {
    const cover = await given({ branchIds: [w.mosul.id] }, admin);
    await start(cover.id);
    await w.owner.query("update branches set is_active = false where id = $1", [w.mosul.id]);
    expect((await me()).cover).toBeNull();
    await w.owner.query("update branches set is_active = true where id = $1", [w.mosul.id]);
  });

  test("تُنهى مرة واحدة، ومن في الفرع الآخر يعرف أن في صندوقه نقداً", async () => {
    const cover = await given();
    await putInBox(w, person.id, w.basra.id, 25_000);
    const res = await end(cover.id);
    expect(res.json()).toMatchObject({ state: "past", leavesCash: true, canEnd: false });
    expect(res.body).not.toContain("25000");
    expect((await end(cover.id)).json()).toMatchObject({ code: "cover_ended" });
    // نقده في صندوق البصرة يظهر في البصرة لا في فرعه
    const line = (branch: { id: number }) =>
      w.must<CashStop[]>(admin, "GET", `/api/cash-line?branchId=${branch.id}`);
    const inBoxes = (stops: CashStop[]) => stops.find(({ code }) => code === "branches")?.amount;
    expect(inBoxes(await line(w.basra))).toBe(25_000);
    expect(inBoxes(await line(w.najaf))).toBe(0);
  });
});

describe("من يعطيها، ولمن", () => {
  test("لا يعطي أحد أكثر مما يعطيه لموظف في ذلك الفرع", async () => {
    // مدير البصرة لا يدير موظف النجف، ومدير الإقليم لا يصل إلى الموصل ولا يعطي دوراً فوقه
    expect((await give({}, w.cookies.manager)).statusCode).toBe(404);
    expect((await give({ branchIds: [w.mosul.id] })).statusCode).toBe(422);
    expect((await give({ role: "auditor" })).statusCode).toBe(403);
    expect((await give({ role: "hq_admin" }, admin)).statusCode).toBe(422);
    expect((await give({}, cookie)).statusCode).toBe(403);
    // ومدير الفرع يعطي موظفه دوراً آخر في فرعه نفسه
    const own = await w.addPerson("operations", "branch", { branchId: w.basra.id });
    expect((await give({ userId: own.id }, w.cookies.manager)).statusCode).toBe(201);
    expect(
      (await give({ userId: own.id, branchIds: [w.najaf.id] }, w.cookies.manager)).statusCode,
    ).toBe(422);
    expect(
      (await give({ userId: own.id, role: "branch_manager" }, w.cookies.manager)).statusCode,
    ).toBe(403);
  });

  test("لا يعطيها لنفسه، ولا يعطيها من يغطي", async () => {
    const region = await w.addPerson("region_manager", "region", { regionId: w.south.id });
    const its = await w.signIn(region);
    expect((await give({ userId: region.id }, its)).statusCode).toBe(403);
    const cover = await given({ role: "branch_manager" }, admin);
    await start(cover.id);
    const other = await w.addPerson("operations", "branch", { branchId: w.basra.id });
    expect((await give({ userId: other.id }, cookie)).statusCode).toBe(403);
    // وينهي ما يستطيع مدير البصرة أن ينهيه، إلا تغطيته هو
    expect((await end(cover.id, cookie)).statusCode).toBe(403);
  });

  test("المندوب لا يغطي ولا يُغطى، ومن يعمل هناك بالدور نفسه لا يحتاجها", async () => {
    expect((await give({ userId: w.people.courier.id })).statusCode).toBe(422);
    expect((await give({ role: "courier" })).statusCode).toBe(422);
    expect((await give({ role: "support", branchIds: [w.najaf.id] })).statusCode).toBe(422);
  });

  test("الأيام: لا قبل اليوم، ولا أطول من الحد، ولا فوق تغطية أخرى للفرع نفسه", async () => {
    expect((await give({ startsOn: inDays(-1) })).statusCode).toBe(422);
    expect((await give({ endsOn: inDays(-1) })).statusCode).toBe(422);
    expect((await give({ endsOn: inDays(92) })).statusCode).toBe(422);
    const both = await Promise.all([give(), give()]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    expect((await give({ startsOn: inDays(6), endsOn: inDays(8) })).statusCode).toBe(409);
    expect((await give({ startsOn: inDays(7), endsOn: inDays(8) })).statusCode).toBe(201);
  });

  test("من أصدر كلمة سره لا يعطيه دوراً مالياً", async () => {
    const plain = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    await w.must(regionManager, "POST", `/api/users/${plain.id}/reset-password`);
    expect((await give({ userId: plain.id })).json()).toMatchObject({ code: "second_person" });
    expect((await give({ userId: plain.id }, admin)).statusCode).toBe(201);
  });

  test("الدور الذي يغطي به أحد لا يُسحب من الفروع", async () => {
    const [role] = (await w.must<Role[]>(admin, "GET", "/api/roles")).filter(
      ({ key }) => key === "support",
    );
    if (!role) throw new Error("no role");
    const home = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    await given({ userId: home.id, role: "support" });
    const { label, hint, permissions, grants, requiresMfa } = role;
    const res = await w.call(admin, "PUT", "/api/roles/support", {
      ...{ label, hint, permissions, grants, requiresMfa },
      scopes: ["company"],
    });
    expect([404, 422]).toContain(res.statusCode);
  });
});

describe("السجل وما يُخفى", () => {
  test("كل ما فعله فيها مكتوب تحتها، في سجل الفرع المغطى", async () => {
    const cover = await given();
    await start(cover.id);
    await putInBox(w, person.id, w.basra.id, 5000);
    await w.must(cookie, "POST", "/api/box-checks", { notes: { "1000": 5 } });
    await start(null);
    const { rows } = await w.owner.query<{
      action: string;
      cover_id: number | null;
      branch_id: number;
    }>("select action, cover_id, branch_id from audit_log where actor_id = $1 order by id", [
      person.id,
    ]);
    const covered = rows.filter(({ cover_id }) => cover_id === cover.id);
    expect(covered.map(({ action }) => action)).toContain("user.cover_worked");
    expect(covered.map(({ action }) => action)).toContain("user.cover_left");
    expect(covered.every(({ branch_id }) => branch_id === w.basra.id)).toBe(true);
    const log = await w.must<AuditList>(w.cookies.manager, "GET", `/api/audit?userId=${person.id}`);
    expect(log.items.find(({ action }) => action === "user.cover_worked")).toMatchObject({
      coverRole: "محاسب",
    });
    expect(log.items.find(({ action }) => action === "user.cover_given")).toMatchObject({
      after: { branch: "البصرة", endsOn: inDays(6) },
      coverRole: null,
    });
  });

  test("ما فعله على شحنة يذكر أنه يغطي", async () => {
    const number = await w.stored();
    const cover = await given({ role: "supervisor" });
    await start(cover.id);
    await w.mustAct(cookie, number, "report_missing", { note: "ليست على الرف" });
    const { events } = await w.must<Shipment>(admin, "GET", `/api/shipments/${number}`);
    expect(events.at(-1)).toMatchObject({ isCover: true, branchName: "البصرة" });
    expect(events[0]).toMatchObject({ isCover: false });
  });

  test("من سيعدّ نقد المندوبين في تغطيته لا يراه اليوم من عمله الأول", async () => {
    const auditor = await w.addPerson("support", "branch", { branchId: w.basra.id });
    const its = await w.signIn(auditor);
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    const amount = async () =>
      (await w.must<Shipment>(its, "GET", `/api/shipments/${number}`)).codAmount;
    expect(await amount()).toBe(50_000);
    await given({ userId: auditor.id, startsOn: inDays(1), endsOn: inDays(3) });
    expect(await amount()).toBeNull();
  });
});
