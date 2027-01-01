import {
  type Area,
  type Branch,
  type BranchNeeds,
  type BranchOpenBody,
  type BranchOpened,
  type BranchRouteList,
  blocking,
  type Station,
  type UserList,
  type WorkRulesView,
} from "@dahab/shared";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { ORIGIN } from "../../../test/world.ts";

let w: BranchWork;
let next = 0;

const ROUTE: Omit<NonNullable<BranchOpenBody["routes"]>[number], "branchId"> = {
  carriedBy: "courier",
  ...{ haulerName: null, bothWays: true },
  ...{ costCenter: 500, costOutskirts: 750, costTrip: 10_000 },
  ...{ days: [0, 2], leavesAt: "08:30", hours: 4 },
};
const phone = () => `0781${String(1_000_000 + next++)}`;
const data = (over: Partial<BranchOpenBody> = {}): BranchOpenBody => {
  const code = `N${String(++next).padStart(3, "0")}`;
  return {
    ...{ code, name: `فرع ${code}`, governorate: "karbala", regionId: null },
    ...{ phone: "07701112233", address: null, stage: "not_started" },
    ...over,
  };
};
const full = (over: Partial<BranchOpenBody> = {}): BranchOpenBody =>
  data({
    manager: { fullName: "مدير جديد", phone: phone() },
    linkCourier: { fullName: "مندوب ربط جديد", phone: phone() },
    routes: [
      { ...ROUTE, branchId: w.najaf.id },
      {
        ...ROUTE,
        ...{ branchId: w.mosul.id, bothWays: false, carriedBy: "bus", haulerName: "باص الشمال" },
      },
    ],
    areasAtOpening: [w.areas.zubair],
    newAreas: [{ governorate: "karbala", name: `حي ${next++}`, isCenter: true }],
    rulesFrom: w.basra.id,
    ...over,
  });

const open = (body: object, cookie = w.cookies.admin) =>
  w.call(cookie, "POST", "/api/branches", body);
const opened = async (body: BranchOpenBody): Promise<BranchOpened> => {
  const res = await open(body);
  if (res.statusCode !== 201) throw new Error(res.body);
  return res.json();
};
const get = <T>(url: string, cookie = w.cookies.admin) => w.must<T>(cookie, "GET", url);
const needs = (id: number, cookie?: string) =>
  get<BranchNeeds>(`/api/branches/${id}/needs`, cookie);
const change = (id: number, body: object, cookie = w.cookies.admin) =>
  w.call(cookie, "PATCH", `/api/branches/${id}`, body);
const branchAt = async (areaId: number) =>
  (await get<Area[]>("/api/areas")).find(({ id }) => id === areaId)?.branchId;
/** كل ما يكتبه فتح فرع. لا يزيد إذا رُفض */
const written = async () => {
  const { rows } = await w.owner.query<{ n: number[] }>(`select array[
    (select count(*) from branches), (select count(*) from users), (select count(*) from areas),
    (select count(*) from branch_routes), (select count(*) from work_rules),
    (select count(*) from parties), (select count(*) from audit_log)]::int[] as n`);
  return rows[0]?.n;
};

beforeAll(async () => {
  w = await createBranchWork();
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: w.basra.id, rules: { courierCommission: 1750 }, daysOff: [5] },
    courierRates: [{ governorate: null, isCenter: false, fee: 2500 }],
  });
});
// المنطقة تنتظر فرعاً واحداً، فلا يحجزها اختبار عن الذي بعده
afterEach(() => w.owner.query("update branches set areas_at_opening = '{}'"));
afterAll(() => w.close());

describe("فرع في خطوة واحدة", () => {
  test("بياناته ومديره ومندوب ربطه ومساراته ومناطقه وأرقامه تُحفظ معاً", async () => {
    const body = full();
    const { id, accounts } = await opened(body);
    expect(accounts.map(({ fullName, phone }) => ({ fullName, phone }))).toEqual([
      body.manager,
      body.linkCourier,
    ]);

    const staff = (await get<UserList>(`/api/users?branchId=${id}`)).items;
    expect(staff.map(({ role, branchId }) => [role, branchId]).sort()).toEqual([
      ["branch_manager", id],
      ["courier", id],
    ]);
    const courier = staff.find(({ role }) => role === "courier");
    const { items } = await get<BranchRouteList>(`/api/branch-routes?branchId=${id}`);
    const shown = items.map((route) => [
      ...[route.fromBranchId, route.toBranchId, route.carriedBy, route.haulerName],
      ...[route.driverId, route.costCenter, route.leavesAt],
    ]);
    expect(shown).toHaveLength(3);
    // مندوب الربط يحمل الخارج وحده. مندوب الرجوع من الفرع الآخر
    expect(shown).toContainEqual([id, w.najaf.id, "courier", null, courier?.id, 500, "08:30"]);
    expect(shown).toContainEqual([w.najaf.id, id, "courier", null, null, 500, "08:30"]);
    expect(shown).toContainEqual([id, w.mosul.id, "bus", "باص الشمال", null, 500, "08:30"]);

    const areas = (await get<Area[]>("/api/areas")).filter(({ branchId }) => branchId === id);
    expect(areas.map(({ name }) => name)).toEqual([body.newAreas?.[0]?.name]);
    const rules = await get<WorkRulesView>(`/api/work-rules?branchId=${id}`);
    expect(rules.own).toMatchObject({ rules: { courierCommission: 1750 }, daysOff: [5] });
    expect(rules.own.courierRates).toHaveLength(1);

    // المدير يدخل بكلمته، وتُغيَّر عند أول دخول
    const signIn = await w.app.inject({
      ...{ method: "POST", url: "/api/auth/login", headers: { origin: ORIGIN } },
      payload: { phone: accounts[0]?.phone, password: accounts[0]?.temporaryPassword },
    });
    expect(signIn.statusCode).toBe(200);
  });

  test("ما رُفض في آخره يلغي كله، والخطأ على حقله في النموذج", async () => {
    const taken = { fullName: "رقم مستعمل", phone: w.people.courier.phone };
    const wrong: [object, field: string][] = [
      [{ manager: taken }, "manager.phone"],
      [{ linkCourier: taken }, "linkCourier.phone"],
      [{ routes: [{ ...ROUTE, branchId: 99_999 }] }, "routes.0.toBranchId"],
      [
        {
          routes: [
            { ...ROUTE, branchId: w.najaf.id },
            { ...ROUTE, branchId: w.najaf.id },
          ],
        },
        "routes.1.toBranchId",
      ],
      [{ routes: [{ ...ROUTE, branchId: w.najaf.id, carriedBy: "bus" }] }, "routes.0.haulerName"],
      [{ newAreas: [{ governorate: "basra", name: "العشار", isCenter: true }] }, "newAreas.0.name"],
      [{ areasAtOpening: [99_999] }, "areasAtOpening"],
      [{ rulesFrom: 99_999 }, "rulesFrom"],
      [{ regionId: 99_999 }, "regionId"],
    ];
    const before = await written();
    for (const [over, field] of wrong) {
      const res = await open(full(over));
      expect([res.statusCode, Object.keys(res.json().fields ?? {})]).toEqual([
        expect.toBeOneOf([409, 422]),
        [field],
      ]);
    }
    expect(await written()).toEqual(before);
  });

  test("طلبان معاً بالرمز نفسه: واحد يُفتح، والثاني لا يترك أثراً", async () => {
    const one = full();
    const two = full({ code: one.code });
    const before = (await get<Branch[]>("/api/branches")).length;
    const both = await Promise.all([open(one), open({ ...two, areasAtOpening: [] })]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    expect(await get<Branch[]>("/api/branches")).toHaveLength(before + 1);
    const { items } = await get<UserList>(`/api/users?q=${two.manager?.phone}`);
    const { items: first } = await get<UserList>(`/api/users?q=${one.manager?.phone}`);
    expect(items.length + first.length).toBe(1);
  });

  test("رقم مديره في فريق تاجر: لا يُفتح، ويصل الطلب إلى الإدارة", async () => {
    const manager = { fullName: "عضو عند تاجر", phone: "07801111111" };
    const res = await open(full({ manager }));
    expect([res.statusCode, res.json()]).toEqual([
      409,
      expect.objectContaining({ code: "phone_clash" }),
    ]);
    expect(res.json().fields).toHaveProperty(["manager.phone"]);
    const asked = await get<{ phone: string }[]>("/api/phone-clashes");
    expect(asked.map(({ phone }) => phone)).toContain(manager.phone);
  });

  test("لمن يفتح الفروع وحده، وكل جزء يحتاج صلاحيته", async () => {
    expect((await open(full(), w.cookies.manager)).statusCode).toBe(403);
    const { key } = await w.must<{ key: string }>(w.cookies.admin, "POST", "/api/roles", {
      ...{ label: "يفتح الفروع فقط", hint: "بلا موظفين ولا مناطق", scopes: ["company"] },
      ...{ permissions: ["branches.read", "branches.write"], grants: [], requiresMfa: true },
    });
    const opener = await w.signIn(await w.addPerson(key, "company"));
    const before = await written();
    const person = { fullName: "شخص جديد", phone: phone() };
    for (const over of [
      { manager: person },
      { linkCourier: person },
      { newAreas: [{ governorate: "karbala", name: "بلا صلاحية", isCenter: true }] },
      { areasAtOpening: [w.areas.zubair] },
      { rulesFrom: w.basra.id },
    ] as const) {
      expect((await open(data(over as object), opener)).statusCode).toBe(403);
    }
    expect(await written()).toEqual(before);
    const routes = [{ ...ROUTE, branchId: w.najaf.id }];
    expect((await open(data({ routes }), opener)).statusCode).toBe(201);
  });
});

describe("ما ينقصه قبل أن يبدأ", () => {
  test("مناطقه عند من يوصل إليها الآن حتى يبدأ، ثم تنتقل إليه كلها", async () => {
    const { zubair, ashar } = w.areas;
    const { id } = await opened(data({ areasAtOpening: [ashar] }));
    expect(await branchAt(ashar)).toBe(w.basra.id);
    await w.create({ areaId: ashar });

    // تتغير القائمة قبل البداية، والمنطقة لا تنتظر فرعين
    const other = await opened(data());
    const clash = await change(other.id, { areasAtOpening: [ashar] });
    expect([clash.statusCode, clash.json().code]).toEqual([409, "area_awaited"]);
    expect((await change(id, { areasAtOpening: [zubair] })).statusCode).toBe(200);
    expect((await change(other.id, { areasAtOpening: [ashar] })).statusCode).toBe(200);
    expect(await needs(id)).toMatchObject({ areasAtOpening: [zubair], areas: 0, unpriced: 0 });

    expect((await change(id, { stage: "working" })).statusCode).toBe(200);
    expect([await branchAt(zubair), await branchAt(ashar)]).toEqual([id, w.basra.id]);
    expect(await needs(id)).toMatchObject({ areasAtOpening: [], areas: 1 });
    const { rows } = await w.owner.query(
      `select before, after from audit_log where action = 'area.updated' and entity_id = $1
       order by id desc limit 1`,
      [String(zubair)],
    );
    expect(rows[0]).toMatchObject({ after: { branch: expect.stringContaining("فرع N") } });

    const late = await change(id, { areasAtOpening: [ashar] });
    expect([late.statusCode, late.json().fields]).toEqual([
      422,
      { areasAtOpening: expect.stringContaining("بدأ هذا الفرع") },
    ]);
    await w.must(w.cookies.admin, "PATCH", `/api/areas/${zubair}`, { branchId: w.basra.id });
  });

  test("فرع يبدأ من يومه تنتقل إليه مناطقه في الخطوة نفسها", async () => {
    const { id } = await opened(data({ stage: "working", areasAtOpening: [w.areas.zubair] }));
    expect(await branchAt(w.areas.zubair)).toBe(id);
    await w.must(w.cookies.admin, "PATCH", `/api/areas/${w.areas.zubair}`, {
      branchId: w.basra.id,
    });
  });

  test("تقول ما ينقص حتى يكتمل، ولا يراها فرع آخر", async () => {
    const { id } = await opened(data({ phone: null }));
    const all = await needs(id);
    expect(all.missing).toEqual([
      ...["manager", "store", "cashier", "courier", "areas", "prices"],
      ...["covered", "commission", "box", "merchants", "routes", "phone", "emergency"],
    ]);
    expect((await w.call(w.cookies.manager, "GET", `/api/branches/${id}/needs`)).statusCode).toBe(
      404,
    );

    for (const role of ["branch_manager", "operations", "accountant", "courier"]) {
      await w.addPerson(role, "branch", { branchId: id });
    }
    const route = { ...ROUTE, driverId: null, fromBranchId: id, toBranchId: w.najaf.id };
    await w.must(w.cookies.admin, "POST", "/api/branch-routes", { ...route, bothWays: false });
    expect(blocking((await needs(id)).missing)).toEqual(["areas", "prices"]);
    // طريق واحد لا يكفي: ما يخرج منه ولا يرجع إليه
    expect((await needs(id)).missing).toContain("routes");
    const back = { ...route, fromBranchId: w.najaf.id, toBranchId: id, bothWays: false };
    await w.must(w.cookies.admin, "POST", "/api/branch-routes", back);

    // منطقة بلا سعر عام: موجودة، ولا تُقبل إليها شحنة
    const area = { governorate: "karbala", name: "طويريج", isCenter: false, branchId: id };
    await w.must(w.cookies.admin, "POST", "/api/areas", area);
    expect(await needs(id)).toMatchObject({
      missing: ["prices", "covered", "box", "merchants", "phone", "emergency"],
      ...{ areas: 1, unpriced: 1, uncovered: 1, unpaid: [] },
    });
    await w.must(w.cookies.admin, "POST", "/api/prices", {
      ...{ priceListId: null, originBranchId: null, governorate: "karbala", isCenter: false },
      ...{ fee: 6000, effectiveFrom: null },
    });
    const ready = await needs(id);
    expect(blocking(ready.missing)).toEqual([]);
    expect(ready.missing).toEqual(["covered", "box", "merchants", "phone", "emergency"]);
  });

  /** فرع يعمل بفريقه ومنطقة، ولم يُكمل نصائحه */
  const working = async () => {
    const { id } = await opened(
      data({
        ...{ stage: "working", phone: null },
        newAreas: [{ governorate: "karbala", name: `حي ${next++}`, isCenter: false }],
      }),
    );
    const add = (role: string) => w.addPerson(role, "branch", { branchId: id });
    const [manager, accountant, courier] = [
      await add("branch_manager"),
      await add("accountant"),
      await add("courier"),
    ];
    const area = (await get<Area[]>("/api/areas")).find(({ branchId }) => branchId === id);
    if (!area) throw new Error("no area in the new branch");
    return {
      ...{ id, manager: await w.signIn(manager), cashier: await w.signIn(accountant), courier },
      ...{ areaId: area.id, missing: async () => (await needs(id)).missing },
    };
  };

  test("كل نصيحة تختفي وحدها حين يُفعل ما تطلبه من شاشته، والقائمة تفرغ في آخرها", async () => {
    const { id, manager, cashier, courier, areaId, missing } = await working();
    const box = { notes: {} };
    await w.must(manager, "PUT", `/api/dispatch/areas/${areaId}`, {
      ...{ ranked: [courier.id], others: [] },
    });
    expect(await missing()).toEqual(["box", "merchants", "routes", "phone", "emergency"]);
    // صندوق فارغ يُعدّ أيضاً، فيُعرف أنه بدأ من صفر
    await w.must(cashier, "POST", "/api/box-checks", box);
    expect(await missing()).toEqual(["merchants", "routes", "phone", "emergency"]);
    await w.must(manager, "POST", "/api/merchants", {
      ...{ name: "تاجر الفرع الأول", phone: phone(), branchId: id },
      ...{ address: null, goodsType: null, allowOpen: false },
    });
    expect(await missing()).toEqual(["routes", "phone", "emergency"]);
    const route = { ...ROUTE, driverId: null, fromBranchId: id, toBranchId: w.najaf.id };
    await w.must(w.cookies.admin, "POST", "/api/branch-routes", route);
    await change(id, { phone: "07701112233", emergencyPhone: "122" });
    expect(await missing()).toEqual([]);

    // غادر مندوب المنطقة: رجع سطره وسطر المندوب، فالفرع لا يعمل بلا مندوب
    await w.must(w.cookies.admin, "PATCH", `/api/users/${courier.id}`, { isActive: false });
    expect(await missing()).toEqual(["courier", "covered", "commission"]);
  });

  test("مندوب بلا أجر يُسمّى، ومن له راتب أو عمولة الفرع أو يعمل تحت غيره لا يُسأل عنه", async () => {
    const { id, manager, courier } = await working();
    const pay = (over: object) =>
      w.must(manager, "PUT", `/api/couriers/${courier.id}/pay`, {
        ...{ commission: null, rates: [], pickupPay: null, salary: null, cashLimit: null },
        ...{ takesAtClosing: true, ...over },
      });
    const unpaid = async () => (await needs(id)).unpaid.map((one) => one.id);
    expect(await unpaid()).toEqual([]);
    await pay({ commission: 0 });
    expect(await unpaid()).toEqual([courier.id]);
    // من لا يحدد الأجر ولا يرى الموظفين يعرف العدد وحده
    const clerk = await w.signIn(await w.addPerson("data_entry", "branch", { branchId: id }));
    expect(await needs(id, clerk)).toMatchObject({ unpaid: [], unpaidCount: 1 });
    await pay({ commission: 0, salary: 600_000 });
    expect(await unpaid()).toEqual([]);
    await pay({ commission: 0, rates: [{ governorate: null, isCenter: false, fee: 1000 }] });
    expect(await unpaid()).toEqual([]);
    await pay({});
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      ...{ branchId: id, rules: { courierCommission: 0 }, daysOff: null, courierRates: [] },
    });
    expect(await unpaid()).toEqual([courier.id]);
    await w.owner.query(
      "insert into courier_setups (courier_id, main_courier_id) values ($1, $2) on conflict (courier_id) do update set main_courier_id = $2",
      [courier.id, w.people.courier.id],
    );
    expect(await unpaid()).toEqual([]);
  });

  test("ما ليس من عمل القارئ يقول من يكمله، وما يكمله هو لا يقول شيئاً", async () => {
    const { id, manager } = await working();
    const { missing, doers } = await needs(id, manager);
    expect(missing).toEqual(["covered", "box", "merchants", "routes", "phone", "emergency"]);
    // ومعها كل دور تضيفه الشركة وله هذا العمل
    const office = expect.arrayContaining(["الإدارة العامة"]);
    expect(doers).toEqual({ box: ["محاسب"], routes: office, phone: office, emergency: office });
    // الإدارة تكمل كل شيء إلا ما يُفعل في الفرع نفسه
    expect(Object.keys((await needs(id)).doers).sort()).toEqual(["box", "covered"]);
  });

  test("من يغطي الفرع الآن يُحسب من فريقه، ولا يُحسب بعد أن تنتهي تغطيته", async () => {
    const { id } = await opened(data());
    await w.owner.query(
      `insert into branch_covers (user_id, role, branch_id, starts_on, ends_on, reason, given_by,
         given_by_name)
       select id, 'accountant', $1, current_date - 1, current_date + 2, 'أول أسبوع', $3, 'مدير'
       from users where id = $2`,
      [id, w.people.courier2.id, w.people.courier.id],
    );
    expect((await needs(id)).missing).not.toContain("cashier");
    await w.owner.query(
      "update branch_covers set ends_on = current_date - 1 where branch_id = $1",
      [id],
    );
    expect((await needs(id)).missing).toContain("cashier");
  });
});

test("الكرخ والرصافة محطتان في فرع بغداد: موظفون ومخزون لكل منهما، بلا صندوق ولا تسوية", async () => {
  const parties = async () =>
    (await w.owner.query("select count(*)::int as n from parties")).rows[0].n;
  const { id } = await opened(data({ stage: "working", governorate: "baghdad" }));
  const before = await parties();
  const add = async (name: string) =>
    (
      await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/stations", {
        ...{ branchId: id, name, kind: "hub", address: null },
      })
    ).id;
  const [karkh, rusafa] = [await add("الكرخ"), await add("الرصافة")];
  expect(await parties()).toBe(before);

  const manager = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: id }));
  const at = async (stationId: number) => {
    const person = await w.addPerson("operations", "branch", { branchId: id });
    await w.must(manager, "PATCH", `/api/users/${person.id}`, {
      placement: { role: "operations", scope: "branch", regionId: null, branchId: id, stationId },
    });
    return w.signIn(person);
  };
  const [inKarkh, inRusafa] = [await at(karkh), await at(rusafa)];

  await w.must(w.cookies.admin, "POST", "/api/prices", {
    ...{ priceListId: null, originBranchId: null, governorate: "baghdad", isCenter: true },
    ...{ fee: 5000, effectiveFrom: null },
  });
  const area = { governorate: "baghdad", name: "المنصور", isCenter: true, branchId: id };
  const { id: areaId } = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/areas", area);
  const numbers: string[] = [];
  for (let i = 0; i < 3; i++) {
    const number = await w.create({ governorate: "baghdad", areaId });
    // كأن تاجرها من بغداد وجاء بها إلى المحطة
    await w.owner.query(
      "update shipments set origin_branch_id = $1, current_branch_id = $1 where number = $2",
      [id, number],
    );
    numbers.push(number);
  }
  const store = (cookie: string, list: string[]) =>
    w.scanAll(cookie, "receive", list, {}, { ...w.basra, id });
  expect((await store(inKarkh, numbers.slice(0, 2))).ok).toBe(true);
  expect((await store(inRusafa, numbers.slice(2))).ok).toBe(true);

  const stations = await get<Station[]>("/api/stations", manager);
  expect(
    stations.map(({ name, staffCount, shipmentCount }) => [name, staffCount, shipmentCount]),
  ).toEqual([
    ["الرصافة", 1, 1],
    ["الكرخ", 1, 2],
  ]);
  const there = await get<{ items: { number: string }[] }>(
    `/api/shipments?stationId=${karkh}`,
    manager,
  );
  expect(there.items.map(({ number }) => number).sort()).toEqual(numbers.slice(0, 2).sort());
});
