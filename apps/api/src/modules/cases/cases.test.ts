import { randomUUID } from "node:crypto";
import type { Case, CaseCounts, CaseDetail, CasePerson, MerchantBalance } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";

let w: BranchWork;
let supportPerson: Person;
let support: string;
let regionPerson: Person;
let region: string;
let managerPerson: Person;
let manager: string;

beforeAll(async () => {
  w = await createBranchWork();
  supportPerson = await w.addPerson("support", "branch", { branchId: w.basra.id });
  support = await w.signIn(supportPerson);
  regionPerson = await w.addPerson("region_manager", "region", { regionId: w.south.id });
  region = await w.signIn(regionPerson);
  managerPerson = await w.addPerson("branch_manager", "branch", { branchId: w.basra.id });
  manager = await w.signIn(managerPerson);
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const report = (cookie: string, kind: string, over: object = {}) =>
  w.call(cookie, "POST", "/api/cases", {
    kind,
    number: null,
    courierId: null,
    merchantId: null,
    branchId: null,
    value: 0,
    note: "ما حدث",
    ...over,
  });
const open = async (cookie: string, kind: string, over: object = {}): Promise<number> => {
  const res = await report(cookie, kind, over);
  if (res.statusCode !== 201) throw new Error(`${kind}: ${res.body}`);
  return res.json().id;
};
const get = (id: number, cookie = w.cookies.admin) =>
  w.must<CaseDetail>(cookie, "GET", `/api/cases/${id}`);
const step = (cookie: string, id: number, name: string, over: object = {}) =>
  w.call(cookie, "POST", `/api/cases/${id}/steps`, { step: name, note: "سبب مكتوب", ...over });
const mustStep = async (cookie: string, id: number, name: string, over: object = {}) => {
  const res = await step(cookie, id, name, over);
  if (res.statusCode !== 200) throw new Error(`${name}: ${res.body}`);
};
const tick = () => w.app.background.runNow("case_deadlines");
const pass = (id: number) =>
  w.owner.query("update cases set due_at = now() - interval '1 minute' where id = $1", [id]);
const ownerOf = async (id: number) =>
  (await w.owner.query("select owner_id, level from cases where id = $1", [id])).rows[0];

describe("حدود البلاغ اليدوي", () => {
  test("يتحقق من الموظف قبل الفتح وقبل رد نتيجة طلب سابق", async () => {
    const requestId = randomUUID();
    const wrong = { requestId, expectedUserId: managerPerson.id };
    const refused = await report(support, "other", wrong);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: "work_changed" });
    expect((await w.owner.query("select id from cases")).rows).toHaveLength(0);
    await open(support, "other", { requestId, expectedUserId: supportPerson.id });
    expect((await report(support, "other", wrong)).json()).toMatchObject({ code: "work_changed" });
  });

  test("لا يفتح الفرع باسم غيره ولا يفتح الإقليم خارج نطاقه أو باسم الإدارة", async () => {
    expect((await report(support, "other", { branchId: w.najaf.id })).statusCode).toBe(422);
    expect((await report(region, "other", { branchId: w.mosul.id })).statusCode).toBe(422);
    expect((await report(region, "other")).statusCode).toBe(422);
    expect(
      (await report(region, "complaint", { branchId: w.najaf.id, courierId: supportPerson.id }))
        .statusCode,
    ).toBe(422);
    const local = await open(region, "other", { branchId: w.najaf.id });
    const personal = await open(region, "complaint", { courierId: supportPerson.id });
    const general = await open(w.cookies.admin, "other");
    const { rows } = await w.owner.query("select id, branch_id from cases order by id");
    expect(rows).toEqual([
      { id: local, branch_id: w.najaf.id },
      { id: personal, branch_id: w.basra.id },
      { id: general, branch_id: null },
    ]);
  });

  test("مشكلة أخرى تقبل شحنة داخل النطاق أو بلاغاً عاماً، دون خلط الحالتين", async () => {
    const number = await w.stored();
    const body = { number, requestId: randomUUID() };
    expect((await report(w.cookies.mosulManager, "other", body)).statusCode).toBe(404);
    const linked = await open(support, "other", body);
    expect(await get(linked, support)).toMatchObject({
      kind: "other",
      number,
      shipment: { number },
    });
    expect(await open(support, "other", body)).toBe(linked);
    expect((await report(support, "other", { number })).json()).toMatchObject({
      code: "already_reported",
    });
    const general = await open(support, "other", { value: 1000 });
    expect(await get(general, support)).toMatchObject({
      kind: "other",
      number: null,
      shipment: null,
      value: 1000,
    });
  });

  test("لا تطغى الشحنة على المشكو عليه أو التاجر ولا تُهمل الحقول المتعارضة", async () => {
    const number = await w.stored();
    const courierId = managerPerson.id;
    const merchantId = w.shop;
    for (const [kind, fields] of [
      ["complaint", { number, courierId }],
      ["merchant_fraud", { number, merchantId }],
      ["road_closed", { number }],
      ["other", { number, value: 1000 }],
      ["other", { number, courierId }],
      ["other", { number, merchantId }],
      ["other", { courierId }],
      ["other", { merchantId }],
      ["damaged", { number, value: 1000 }],
      ["damaged", { number, courierId }],
      ["damaged", { number, merchantId }],
      ["damaged", { number, branchId: w.mosul.id }],
    ] as const) {
      expect((await report(w.cookies.admin, kind, fields)).statusCode).toBe(422);
    }
    expect((await w.owner.query("select id from cases")).rows).toHaveLength(0);
    await open(w.cookies.admin, "damaged", { number, branchId: w.basra.id });
  });
});

describe("صاحبها ومهلتها", () => {
  test("كل قضية تصل من يملك صلاحيتها في فرعها، ومعها موعد", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    expect(await ownerOf(id)).toEqual({ owner_id: supportPerson.id, level: 0 });
    const file = await get(id, support);
    expect(file).toMatchObject({ stage: "open", isMine: true });
    expect(new Date(file.dueAt ?? 0).getTime()).toBeGreaterThan(Date.now());
    expect(file.events).toMatchObject([{ kind: "opened", note: "ما حدث" }]);
  });

  test("تجاوزت مهلتها فتصعد درجة درجة، ولا تتجاوز الإدارة", async () => {
    const id = await open(support, "duplicate_order", { number: await w.stored() });
    for (const level of [1, 2, 3, 3]) {
      await pass(id);
      await tick();
      expect(await ownerOf(id)).toMatchObject({ level });
    }
    const { events } = await get(id);
    expect(events.filter(({ kind }) => kind === "escalated")).toHaveLength(3);
  });

  test("التي تنتظر غيرنا لا تصعد، وبعد 48 ساعة تعود لصاحبها", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    await mustStep(support, id, "wait", { waitingFor: "merchant" });
    await pass(id);
    await tick();
    expect(await ownerOf(id)).toMatchObject({ level: 0 });
    await w.owner.query("update cases set waiting_since = now() - interval '49 hours'");
    await tick();
    const file = await get(id);
    expect(file).toMatchObject({ stage: "investigating", waitingFor: null, level: 0 });
    // مدة الانتظار لا تُحسب من مهلته
    expect(new Date(file.dueAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 47 * 3_600_000);
  });

  test("أُوقف صاحبها فتنتقل إلى غيره", async () => {
    const leaving = await w.addPerson("support", "branch", { branchId: w.najaf.id });
    const id = await open(w.cookies.najafStore, "incomplete_data", { number: await w.create() });
    expect(await ownerOf(id)).toMatchObject({ owner_id: leaving.id });
    await w.owner.query("update users set is_active = false where id = $1", [leaving.id]);
    await tick();
    expect((await ownerOf(id)).owner_id).toBe(regionPerson.id);
  });
});

describe("من يفعل ماذا", () => {
  test("البسيطة يغلقها صاحبها، وما قد يُعوّض يغلقه من يقرر وليس من فتحها", async () => {
    const simple = await open(w.cookies.store, "duplicate_order", { number: await w.stored() });
    expect((await step(w.cookies.store, simple, "close", { outcome: "solved" })).statusCode).toBe(
      403,
    );
    await mustStep(support, simple, "close", { outcome: "solved" });
    expect(await get(simple)).toMatchObject({ outcome: "solved", steps: ["reopen"] });
    expect((await step(support, simple, "note")).statusCode).toBe(409);

    const damaged = await open(manager, "damaged", { number: await w.stored() });
    const close = (cookie: string) => step(cookie, damaged, "close", { outcome: "not_proven" });
    expect((await close(support)).statusCode).toBe(403);
    expect((await close(manager)).statusCode).toBe(403);
    expect((await close(region)).statusCode).toBe(200);
  });

  test("طلب القرار يصل من فوقه، والتحويل لمن يعمل في الفرع وحده", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const colleagues = await w.must<{ id: string }[]>(
      support,
      "GET",
      `/api/cases/${id}/colleagues`,
    );
    expect(colleagues.map((one) => one.id)).not.toContain(w.people.courier.id);
    expect((await step(support, id, "assign", { ownerId: w.people.courier.id })).statusCode).toBe(
      422,
    );
    await mustStep(support, id, "ask_decision");
    expect(await get(id)).toMatchObject({ stage: "deciding", level: 1 });
    expect((await step(support, id, "close", { outcome: "solved" })).statusCode).toBe(403);
  });

  test("المندوب والمدقق لا يعملان عليها، وفرع آخر لا يراها", async () => {
    const number = await w.stored();
    const id = await open(support, "incomplete_data", { number });
    const auditor = await w.signIn(await w.addPerson("auditor", "company"));
    expect((await step(auditor, id, "note")).statusCode).toBe(403);
    expect((await get(id, auditor)).steps).toEqual([]);
    expect((await report(w.cookies.courier, "other")).statusCode).toBe(403);
    expect((await w.call(w.cookies.mosulManager, "GET", `/api/cases/${id}`)).statusCode).toBe(404);
    expect((await step(w.cookies.mosulManager, id, "note")).statusCode).toBe(404);
    // فرع المصدر طرف فيها
    expect((await w.call(w.cookies.najafStore, "GET", `/api/cases/${id}`)).statusCode).toBe(200);
  });

  test("إعادة الفتح خلال سبعة أيام، ولا تُفتح مرتين على شحنة", async () => {
    const number = await w.stored();
    const id = await open(support, "duplicate_order", { number });
    expect((await report(support, "duplicate_order", { number })).statusCode).toBe(409);
    await mustStep(support, id, "close", { outcome: "solved" });
    const again = await open(support, "duplicate_order", { number });
    expect((await step(support, id, "reopen")).statusCode).toBe(409);
    await mustStep(support, again, "close", { outcome: "solved" });
    await mustStep(support, id, "reopen");
    expect(await get(id)).toMatchObject({ stage: "investigating", outcome: null });
    await mustStep(manager, id, "close", { outcome: "solved" });
    await w.owner.query("update cases set closed_at = now() - interval '8 days'");
    expect((await step(support, id, "reopen")).statusCode).toBe(409);
  });
});

describe("الإغلاق وإعادة الفتح من سجل محدد", () => {
  const version = (file: CaseDetail) => ({
    expectedUserId: supportPerson.id,
    expectedIsMine: file.isMine,
    expectedEventId: file.events.at(-1)?.id ?? null,
  });

  test("تغيّر الملاحظة يمنع الإغلاق ثم ينجح طلب واحد من كل زوج متزامن", async () => {
    const id = await open(w.cookies.store, "duplicate_order", { number: await w.stored() });
    const before = await get(id, support);
    const close = (file: CaseDetail) =>
      step(support, id, "close", { ...version(file), outcome: "solved" });
    await mustStep(manager, id, "note", { note: "وردت إفادة جديدة" });
    const stale = await close(before);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "case_changed" });
    const latest = await get(id, support);
    expect(latest.closedAt).toBeNull();
    const closed = await Promise.all([close(latest), close(latest)]);
    expect(closed.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    expect(closed.find((res) => res.statusCode === 409)?.json()).toMatchObject({
      code: "case_changed",
    });
    const file = await get(id, support);
    expect(file).toMatchObject({ stage: "closed", outcome: "solved", steps: ["reopen"] });
    expect(file.events.filter((event) => event.kind === "closed")).toHaveLength(1);
    const reopen = () => step(support, id, "reopen", version(file));
    const results = await Promise.all([reopen(), reopen()]);
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((res) => res.statusCode === 409)?.json()).toMatchObject({
      code: "case_changed",
    });
    const current = await get(id, support);
    expect(current).toMatchObject({ stage: "investigating", outcome: null, closedAt: null });
    expect(current.events.filter((event) => event.kind === "reopen")).toHaveLength(1);
  });

  test("لا يُعاد فتح قضيتين من النوع نفسه لشحنة واحدة ولا يظهر رقم القضية في التعارض", async () => {
    const number = await w.stored();
    const closed = async () => {
      const id = await open(w.cookies.store, "duplicate_order", { number });
      await mustStep(support, id, "close", { outcome: "solved" });
      return get(id, support);
    };
    const files = [await closed(), await closed()];
    const results = await Promise.all(
      files.map((file) => step(support, file.id, "reopen", version(file))),
    );
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    const conflict = {
      code: "already_reported",
      message: "توجد قضية مفتوحة من النوع نفسه لهذه الشحنة.",
    };
    expect(results.find((res) => res.statusCode === 409)?.json()).toMatchObject(conflict);
    const current = await Promise.all(files.map((file) => get(file.id, support)));
    expect(current.filter((file) => file.closedAt === null)).toHaveLength(1);
    expect(
      current.flatMap((file) => file.events.filter((event) => event.kind === "reopen")),
    ).toHaveLength(1);
    // إذا سبق فحص التطبيق القيد في التشغيل أعلاه، نتحقق من رد القيد نفسه أيضاً.
    const error = new Error("insert", { cause: { code: "23505", constraint: "cases_one_open" } });
    expect(fromUniqueViolation(error)).toMatchObject({ ...conflict, status: 409 });
  });

  test("لا يكشف اختلاف السجل للفرع الغريب وينتهي حق إعادة الفتح ولو بقي السجل نفسه", async () => {
    const id = await open(w.cookies.store, "duplicate_order", { number: await w.stored() });
    const elsewhere = (name: string) =>
      step(w.cookies.mosulManager, id, name, {
        ...(name === "close" && { outcome: "solved" }),
        expectedEventId: null,
      });
    expect((await elsewhere("close")).statusCode).toBe(404);
    await mustStep(support, id, "close", { outcome: "solved" });
    expect((await elsewhere("reopen")).statusCode).toBe(404);
    const file = await get(id, support);
    expect(file.steps).toContain("reopen");
    expect((await get(id, w.cookies.najafStore)).steps).toContain("reopen");
    await w.owner.query("update cases set closed_at=now()-interval '7 days 1 minute' where id=$1", [
      id,
    ]);
    const expired = await step(support, id, "reopen", version(file));
    expect(expired.statusCode).toBe(409);
    expect(expired.json()).toMatchObject({ code: "case_closed" });
    expect(await get(id, support)).toMatchObject({
      stage: "closed",
      steps: [],
      events: file.events,
    });
  });

  test("تمنع المطالبة السارية الإغلاق ودفع التعويض يمنع إعادة فتح قضية يدوية", async () => {
    const id = await open(support, "damaged", { number: await w.stored() });
    const claim = await w.must<{ id: number }>(manager, "POST", `/api/cases/${id}/compensations`, {
      reason: "partial",
      basis: "agreed",
      amount: 40_000,
      isMass: false,
      note: "كسر جزئي",
    });
    const pending = await get(id, region);
    expect(pending.steps).not.toContain("close");
    expect(
      (
        await step(region, id, "close", {
          outcome: "not_proven",
          expectedEventId: pending.events.at(-1)?.id ?? null,
        })
      ).statusCode,
    ).toBe(403);
    const path = `/api/compensations/${claim.id}/steps`;
    await w.must(region, "POST", path, { step: "approve", note: "موافق" });
    await w.must(support, "POST", path, { step: "accept", note: "وافق التاجر" });
    const paid = await get(id, support);
    expect(paid).toMatchObject({ stage: "closed", outcome: "compensated", steps: [] });
    const blocked = await step(support, id, "reopen", version(paid));
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({ code: "case_closed" });
    expect((await get(id, support)).events).toEqual(paid.events);
  });
});

describe("الشكوى والبلاغ السري", () => {
  test("لا يراها من هي عليه، ولا يقرر فيها", async () => {
    const id = await open(manager, "complaint", { courierId: supportPerson.id });
    expect((await w.call(support, "GET", `/api/cases/${id}`)).statusCode).toBe(404);
    const { items } = await w.must<{ items: Case[] }>(support, "GET", "/api/cases");
    expect(items).toEqual([]);
    expect(await get(id, region)).toMatchObject({ heldByName: expect.any(String) });
  });

  test("بحث الأسماء والتجار يطابق الحساب المفتوح ولا يُخزن", async () => {
    for (const url of ["/api/case-people?q=ab", "/api/merchants?q=ab"]) {
      const read = (expected: string) =>
        w.app.inject({
          url,
          method: "GET",
          headers: { "x-expected-user-id": expected },
          cookies: { dahab_session: manager },
        });
      const found = await read(managerPerson.id);
      expect(found.statusCode).toBe(200);
      expect(found.headers["cache-control"]).toContain("no-store");
      const stale = await read(supportPerson.id);
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "work_changed" });
    }
  });
  test("يختار من تخصه باسمه، من فرعه وحده", async () => {
    const find = (cookie: string, q: string) =>
      w.must<CasePerson[]>(cookie, "GET", `/api/case-people?q=${encodeURIComponent(q)}`);
    const { phone, id } = managerPerson;
    expect(await find(support, phone)).toContainEqual(expect.objectContaining({ id }));
    expect(await find(w.cookies.najafStore, phone)).not.toContainEqual(
      expect.objectContaining({ id }),
    );
    // علامات البحث تُقرأ حرفاً
    expect(await find(support, "%%")).toEqual([]);
  });

  test("يتقدّم الاسم المطابق على أكثر من ثماني نتائج ولا يندمج شخصان بالاسم والدور نفسيهما", async () => {
    const { rows } = await w.owner.query<{ id: string; full_name: string }>(
      `insert into users(full_name,phone,role,scope,branch_id)
        select case when n>10 then 'Zed%_88' else 'AA '||n||' Zed%_88' end,
          '0787'||lpad(n::text,7,'0'),'operations','branch',$1
        from generate_series(1,12) n returning id,full_name`,
      [w.basra.id],
    );
    try {
      const exact = rows
        .filter((row) => row.full_name === "Zed%_88")
        .map((row) => row.id)
        .sort();
      const find = () =>
        w.must<CasePerson[]>(support, "GET", `/api/case-people?q=${encodeURIComponent("zed%_88")}`);
      const found = await find();
      expect(found).toHaveLength(8);
      expect(found.slice(0, 2).map((row) => row.id)).toEqual(exact);
      expect(await find()).toEqual(found);
      await w.owner.query("update users set is_active=false where id=$1", [exact[0]]);
      expect((await find()).filter((row) => row.name === "Zed%_88").map((row) => row.id)).toEqual(
        exact.slice(1),
      );
    } finally {
      await w.owner.query("delete from users where id=any($1::uuid[])", [
        rows.map((row) => row.id),
      ]);
    }
  });

  test("الأسماء المتطابقة تمتد لعدة صفحات بالترتيب نفسه داخل النطاق والغرض", async () => {
    const { rows } = await w.owner.query<{ id: string; full_name: string; branch_id: number }>(
      `insert into users(full_name, phone, role, scope, branch_id)
       select case when n<=20 then 'ZS_90% كريم' else 'AA ZS_90% كريم' end,
         '0786'||lpad(n::text,7,'0'),'operations','branch',case when n<=2 then $2::int else $1::int end
         from generate_series(1,23) n returning id,full_name,branch_id`,
      [w.basra.id, w.mosul.id],
    );
    try {
      const path = `/api/case-people?q=${encodeURIComponent("zs_90% كريم")}`;
      const page = (cookie: string, offset: number, charge = false) =>
        w.must<CasePerson[]>(
          cookie,
          "GET",
          `${path}&offset=${offset}${charge ? "&purpose=charge" : ""}`,
        );
      const expected = (name: string) =>
        rows
          .filter((row) => row.branch_id === w.basra.id && row.full_name === name)
          .map((row) => row.id)
          .sort();
      const exact = expected("ZS_90% كريم");
      const first = await page(support, 0);
      expect(first).toEqual(await w.must(support, "GET", path));
      const second = await page(support, 8);
      const last = await page(support, 16);
      expect([first.length, second.length, last.length]).toEqual([8, 8, 5]);
      expect([...first, ...second, ...last].map((row) => row.id)).toEqual([
        ...exact,
        ...expected("AA ZS_90% كريم"),
      ]);
      expect(await page(manager, 8, true)).toEqual(second);
      expect(await page(region, 16)).toEqual(last);
      expect(await page(support, 24)).toEqual([]);
      expect((await w.call(support, "GET", `${path}&offset=8&purpose=charge`)).statusCode).toBe(
        403,
      );
      for (const invalid of ["-1", "1.5", "bad", "2147483648"])
        expect((await w.call(support, "GET", `${path}&offset=${invalid}`)).statusCode).toBe(422);
    } finally {
      await w.owner.query("delete from users where id=any($1::uuid[])", [
        rows.map((row) => row.id),
      ]);
    }
  });

  test("على المدير: للإدارة وحدها، ولا يراها فرعه", async () => {
    const id = await open(support, "complaint", { courierId: managerPerson.id });
    for (const cookie of [support, manager, region]) {
      expect((await w.call(cookie, "GET", `/api/cases/${id}`)).statusCode).toBe(404);
    }
    expect(await get(id)).toMatchObject({ level: 3 });
    // والقاعدة نفسها تمنعها، لا الخدمة وحدها
    const { rows } = await w.db.asActor(
      {
        id: managerPerson.id,
        fullName: "x",
        role: "branch_manager",
        permissions: [],
        grants: [],
        scope: "branch",
        regionId: null,
        branchId: w.basra.id,
        branchRegionId: w.south.id,
        stationId: null,
      },
      (tx) => tx.execute(`select id from cases where id = ${id}`),
    );
    expect(rows).toEqual([]);
  });
});

describe("ما يفتحه العمل نفسه", () => {
  test("48 ساعة بلا مسح تفتح قضية فقدان، وأول مسح يغلقها", async () => {
    const [silent = "", scanned = ""] = [await w.stored(), await w.stored()];
    await w.owner.query("update shipments set status_changed_at = now() - interval '49 hours'");
    await w.scanAll(w.cookies.store, "stocktake", [scanned]);
    await w.app.background.runNow("case_days");
    const list = (number: string) =>
      w.must<{ items: Case[] }>(support, "GET", `/api/cases?number=${number}`);
    expect((await list(scanned)).items).toEqual([]);
    const { items } = await list(silent);
    expect(items).toMatchObject([{ kind: "missing", openedByName: null }]);
    await w.scanAll(w.cookies.store, "stocktake", [silent]);
    expect((await list(silent)).items).toMatchObject([{ outcome: "found", stage: "closed" }]);
    const id = items[0]?.id;
    if (!id) throw new Error("لم تُفتح قضية الفقدان");
    const automatic = await get(id, support);
    expect(automatic.steps).toEqual([]);
    const refused = await step(support, id, "reopen", {
      expectedEventId: automatic.events.at(-1)?.id ?? null,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: "case_closed" });
  });

  test("سيرفران في اللحظة نفسها: قضية واحدة لكل شحنة، ولا يفشل أحدهما", async () => {
    const numbers = await Promise.all(Array.from({ length: 5 }, () => w.stored()));
    await w.owner.query("update shipments set status_changed_at = now() - interval '49 hours'");
    const run = () => w.app.background.runNow("case_days");
    await Promise.all([run(), run(), run()]);
    const { rows } = await w.owner.query(
      `select s.number, count(c.id)::int as cases from shipments s
       left join cases c on c.shipment_id = s.id where s.number = any($1) group by 1`,
      [numbers],
    );
    expect(rows.map(({ cases }) => cases)).toEqual([1, 1, 1, 1, 1]);
  });

  test("تالفة عند الباب تفتح قضيتها من تسجيل المندوب", async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "damaged_or_missing" });
    const { items } = await w.must<{ items: Case[] }>(
      support,
      "GET",
      `/api/cases?number=${number}`,
    );
    expect(items).toMatchObject([{ kind: "damaged_at_door", isMine: true }]);
  });

  test("الزبون ينكر التسليم: مبلغها موقوف حتى تُحسم", async () => {
    const number = await w.stored({ codAmount: 0, declaredValue: 50_000 });
    await w.goOut(w.people.courier, number);
    await w.proveDoor(number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    await w.owner.query("update merchant_dues set amount = 45000");
    const balance = () =>
      w.must<MerchantBalance>(w.cookies.admin, "GET", `/api/merchants/${w.shop}/balance`);
    expect(await balance()).toMatchObject({ available: 45_000, held: 0 });
    const id = await open(support, "denied_delivery", { number });
    expect(await balance()).toMatchObject({ available: 0, held: 45_000 });
    await mustStep(manager, id, "close", { outcome: "not_proven" });
    expect(await balance()).toMatchObject({ available: 45_000, held: 0 });
  });

  test("عداد الفرع الثاني يشمل القضية المشتركة مثل القائمة ولا يضاعفها في الشركة", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    await w.owner.query("update cases set other_branch_id = $1 where id = $2", [w.najaf.id, id]);
    await pass(id);
    for (const suffix of ["", `&branchId=${w.najaf.id}`, `&branchId=${w.basra.id}`]) {
      const rows = await w.must<{ items: Case[] }>(
        w.cookies.admin,
        "GET",
        `/api/cases?late=true${suffix}`,
      );
      const counts = await w.must<CaseCounts>(
        w.cookies.admin,
        "GET",
        `/api/case-counts${suffix.replace("&", "?")}`,
      );
      expect(rows.items.map((row) => row.id)).toEqual([id]);
      expect(counts.late).toBe(rows.items.length);
      expect(counts.views.working).toBe(1);
    }
  });

  test("أرشيف الدعم يعدّ المغلق القديم والجديد ضمن الفرع والنوع ولا يوسّع تقرير التكرار", async () => {
    const close = async () => {
      const id = await open(support, "duplicate_order", { number: await w.stored() });
      await mustStep(support, id, "close", { outcome: "solved" });
      return id;
    };
    const old = await close();
    await w.owner.query(
      `update cases set created_at = now() - interval '45 days',
       closed_at = now() - interval '40 days', other_branch_id = $2 where id = $1`,
      [old, w.najaf.id],
    );
    const recent = [await close(), await close()];
    const counts = (query: string, cookie = support) =>
      w.must<CaseCounts>(cookie, "GET", `/api/case-counts${query}`);
    expect((await counts("")).views.closed).toBe(2);
    const archive = await counts("?view=closed");
    expect(archive.views.closed).toBe(3);
    expect(archive.repeated).toEqual([]);
    const filter = `?view=closed&branchId=${w.basra.id}&kind=duplicate_order`;
    const list = await w.must<{ items: Case[] }>(support, "GET", `/api/cases${filter}`);
    expect(list.items.map((item) => item.id)).toEqual([...recent.reverse(), old]);
    expect((await counts(filter)).views.closed).toBe(list.items.length);
    expect((await counts("?view=closed&kind=incomplete_data")).views.closed).toBe(0);
    expect((await counts("?view=closed", w.cookies.mosulManager)).views.closed).toBe(0);
    expect((await counts(`?view=closed&branchId=${w.najaf.id}`)).views.closed).toBeGreaterThan(0);
  });

  test("الأعداد على الأزرار كما في القوائم", async () => {
    const number = await w.stored();
    const id = await open(w.cookies.store, "incomplete_data", { number });
    await open(w.cookies.store, "weak_packing", { number });
    await pass(id);
    const counts = await w.must<CaseCounts>(support, "GET", "/api/case-counts");
    expect(counts).toMatchObject({ views: { mine: 1, working: 2, waiting: 0 }, late: 1 });
    const late = await w.must<{ items: Case[] }>(support, "GET", "/api/cases?late=true");
    expect(late.items.map((item) => item.id)).toEqual([id]);
  });
});

describe("تبدّل الحساب وإسناد القضية", () => {
  test("قراءة التفاصيل لا تُخزّن ولا تعرض القضية بعد تبدّل الموظف", async () => {
    const number = await w.stored();
    const id = await open(w.cookies.store, "incomplete_data", { number });
    const read = (expectedUserId: string) =>
      w.app.inject({
        method: "GET",
        url: `/api/cases/${id}`,
        cookies: { dahab_session: support },
        headers: { "x-expected-user-id": expectedUserId },
      });
    const valid = await read(supportPerson.id);
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    expect(valid.json()).toMatchObject({ id, isMine: true, number });
    const switched = await read(managerPerson.id);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect(switched.body).not.toContain(number);
    expect((await read("invalid")).statusCode).toBe(422);
  });

  test("تُراجع الملكية تحت القفل ولا يتكرر الاستلام ولا تُحفظ توقعات الشاشة في السجل", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const original = { expectedUserId: supportPerson.id, expectedIsMine: true };
    const expected = { expectedUserId: managerPerson.id, expectedIsMine: false };
    const before = await get(id, support);
    expect(before.isMine).toBe(true);
    const switched = await step(manager, id, "note", original);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect((await step(w.cookies.mosulManager, id, "take", expected)).statusCode).toBe(404);
    expect((await step(support, id, "note", { expectedIsMine: "false" })).statusCode).toBe(422);
    expect((await get(id)).events).toEqual(before.events);
    const take = () => step(manager, id, "take", expected);
    const responses = await Promise.all([take(), take()]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    expect(responses.find((res) => res.statusCode === 409)?.json()).toMatchObject({
      code: "case_changed",
    });
    const after = await get(id, manager);
    expect(after.isMine).toBe(true);
    expect(after.events.filter((event) => event.kind === "take")).toHaveLength(1);
    const stale = await step(support, id, "note", original);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "case_changed" });
    expect((await get(id)).events).toEqual(after.events);
    const ownerId = supportPerson.id;
    await mustStep(manager, id, "assign", {
      ...expected,
      expectedIsMine: true,
      expectedEventId: after.events.at(-1)?.id ?? null,
      ownerId,
    });
    const { rows } = await w.owner.query(
      "select after from audit_log where action='case.assigned' and entity_id=$1",
      [String(id)],
    );
    expect(rows).toEqual([{ after: { step: "assign", ownerId, note: "سبب مكتوب" } }]);
    await mustStep(support, id, "note");
  });
});

describe("خطوات الملف من شاشة مفتوحة", () => {
  test("كل خطوة متزامنة تُسجل مرة واحدة ولا تكتب ملاحظة من سجل قديم", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    let file = await get(id, support);
    for (const [name, stage] of [
      ["note", "open"],
      ["wait", "waiting"],
      ["resume", "investigating"],
      ["ask_decision", "deciding"],
    ] as const) {
      expect(file.steps).toContain(name);
      const version = {
        expectedUserId: supportPerson.id,
        expectedIsMine: true,
        expectedEventId: file.events.at(-1)?.id ?? null,
      };
      const send = (note: string) =>
        step(support, id, name, {
          ...version,
          note,
          ...(name === "wait" && { waitingFor: "merchant" }),
        });
      const results = await Promise.all([send("النص الأول"), send("النص الثاني")]);
      expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
      expect(results.find((result) => result.statusCode === 409)?.json()).toMatchObject({
        code: "case_changed",
      });
      const next = await get(id, support);
      expect(next).toMatchObject({ stage, waitingFor: name === "wait" ? "merchant" : null });
      expect(next.events).toHaveLength(file.events.length + 1);
      expect(next.events.at(-1)).toMatchObject({
        kind: name,
        note: results[0].statusCode === 200 ? "النص الأول" : "النص الثاني",
      });
      const stale = await step(support, id, "note", version);
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "case_changed" });
      file = await get(id, support);
      expect(file.events).toEqual(next.events);
    }
  });

  test.each(["cases.work", "shipments.read"])(
    "سحب %s يمنع الخطوات حتى مع رقم حدث صحيح",
    async (permission) => {
      const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
      const file = await get(id, support);
      expect(file.steps).toContain("wait");
      const { rows } = await w.owner.query("select permissions from roles where key='support'");
      try {
        await w.owner.query(
          "update roles set permissions=array_remove(permissions,$1) where key='support'",
          [permission],
        );
        const result = await step(support, id, "wait", {
          expectedUserId: supportPerson.id,
          expectedIsMine: true,
          expectedEventId: file.events.at(-1)?.id ?? null,
          waitingFor: "merchant",
        });
        expect(result.statusCode).toBe(403);
        expect((await w.call(support, "GET", `/api/cases/${id}/colleagues`)).statusCode).toBe(403);
        if (permission === "cases.work") expect((await get(id, support)).steps).toEqual([]);
        else expect((await w.call(support, "GET", `/api/cases/${id}`)).statusCode).toBe(403);
        expect(await get(id)).toMatchObject({ stage: "open", events: file.events });
        await tick();
        expect((await ownerOf(id)).owner_id).not.toBe(supportPerson.id);
        const fresh = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
        expect((await ownerOf(fresh)).owner_id).not.toBe(supportPerson.id);
      } finally {
        await w.owner.query("update roles set permissions=$1 where key='support'", [
          rows[0].permissions,
        ]);
      }
    },
  );
});

test("موظفان رأيا القضية بلا صاحب، فيستلمها واحد فقط ولو بقيت للآخر ليست له", async () => {
  const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
  await w.owner.query("update cases set owner_id=null,owner_name=null where id=$1", [id]);
  const file = await get(id, support);
  const expectedEventId = file.events.at(-1)?.id ?? null;
  expect(expectedEventId).not.toBeNull();
  expect(file.isMine).toBe(false);
  expect((await get(id, manager)).isMine).toBe(false);
  const stale = await step(support, id, "take", { expectedEventId: null });
  expect(stale.statusCode).toBe(409);
  expect(stale.json()).toMatchObject({ code: "case_changed" });
  const take = (cookie: string, expectedUserId: string) =>
    step(cookie, id, "take", { expectedUserId, expectedIsMine: false, expectedEventId });
  const results = await Promise.all([
    take(support, supportPerson.id),
    take(manager, managerPerson.id),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  expect(results.find((r) => r.statusCode === 409)?.json()).toMatchObject({ code: "case_changed" });
  const current = await get(id);
  expect(current.events.filter((e) => e.kind === "take")).toHaveLength(1);
  expect(current.events.at(-1)?.kind).toBe("take");
  expect((await ownerOf(id)).owner_id).toBe(
    results[0].statusCode === 200 ? supportPerson.id : managerPerson.id,
  );
});

test("قراءة القضايا والأعداد تتحقق من الموظف دون توسيع النطاق", async () => {
  for (const url of ["/api/cases?view=working", "/api/case-counts"]) {
    const read = (id: string) =>
      w.app.inject({
        method: "GET",
        url,
        headers: { "x-expected-user-id": id },
        cookies: { dahab_session: support },
      });
    const good = await read(supportPerson.id);
    expect(good.statusCode).toBe(200);
    expect(good.headers["cache-control"]).toBe("no-store");
    const stale = await read(managerPerson.id);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "work_changed" });
    expect((await read("bad")).statusCode).toBe(422);
  }
});

describe("زملاء تحويل القضية", () => {
  test("القائمة لمن يستطيع التحويل الآن، ولا يتخطى الاختيار المسجل النطاق أو تعارض المسؤول", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const url = `/api/cases/${id}/colleagues`;
    const read = (expectedUserId: string) =>
      w.app.inject({
        method: "GET",
        url,
        cookies: { dahab_session: manager },
        headers: { "x-expected-user-id": expectedUserId },
      });
    const result = await read(managerPerson.id);
    expect(result.statusCode).toBe(200);
    expect(result.headers["cache-control"]).toContain("no-store");
    for (const ownerId of [supportPerson.id, managerPerson.id]) {
      expect(result.json()).not.toContainEqual(expect.objectContaining({ id: ownerId }));
      expect((await step(manager, id, "assign", { ownerId })).statusCode).toBe(422);
    }
    expect((await read("bad")).statusCode).toBe(422);
    const changed = await read(supportPerson.id);
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ code: "work_changed" });
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
    await mustStep(manager, id, "take");
    expect((await w.call(support, "GET", url)).statusCode).toBe(403);
    await mustStep(manager, id, "close", { outcome: "solved" });
    expect((await read(managerPerson.id)).statusCode).toBe(403);
  });

  test("الاسم والدور قبل الحد، والتحديد لا يعيد غير المؤهل أو غير المطابق", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const url = `/api/cases/${id}/colleagues`;
    const choices = (q: string, selectedId?: string) =>
      w.must<CasePerson[]>(
        support,
        "GET",
        `${url}?q=${encodeURIComponent(q)}${selectedId ? `&selectedId=${selectedId}` : ""}`,
      );
    const { rows } = await w.owner.query<{ id: string }>(
      `insert into users(full_name,phone,role,scope,branch_id)
        select case when n=41 then 'ZZ أحمـد %_ ۳' else 'AA '||n end,'0788'||lpad(n::text,7,'0'),'support','branch',$1
        from generate_series(1,41) n returning id`,
      [w.basra.id],
    );
    try {
      expect((await w.must<CasePerson[]>(support, "GET", url)).length).toBeGreaterThan(31);
      expect(await choices("")).toHaveLength(31);
      expect(await choices("\0")).toEqual(await choices(""));
      const matches = await choices("دَعْم احمد ٣ %_");
      expect(await choices("دَعْم اح\0مد ٣ %_")).toEqual(matches);
      expect(matches).toHaveLength(1);
      const [hit] = matches;
      if (!hit) throw new Error("لم يظهر الزميل");
      expect((await choices("", hit.id))[0]).toEqual(hit);
      expect(await choices("AA", hit.id)).toEqual(await choices("AA"));
      expect((await w.call(support, "GET", `${url}?selectedId=bad`)).statusCode).toBe(422);
      expect((await w.call(support, "GET", `${url}?q=${"a".repeat(101)}`)).statusCode).toBe(422);
      await w.owner.query("update users set is_active=false where id=$1", [hit.id]);
      expect(await choices("احمد", hit.id)).toEqual([]);
      expect((await step(support, id, "assign", { ownerId: hit.id })).statusCode).toBe(422);
    } finally {
      await w.owner.query("delete from users where id=any($1::uuid[])", [
        rows.map((row) => row.id),
      ]);
    }
  });

  test("يستلم مدير إقليم الفرع الثاني عند دخوله في نطاق القضية", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const north = await w.addPerson("region_manager", "region", { regionId: w.north.id });
    const people = async () =>
      (await w.must<CasePerson[]>(w.cookies.admin, "GET", `/api/cases/${id}/colleagues`)).map(
        (person) => person.id,
      );
    expect(await people()).not.toContain(north.id);
    await w.owner.query("update cases set other_branch_id=$1 where id=$2", [w.mosul.id, id]);
    expect(await people()).toContain(north.id);
    await mustStep(w.cookies.admin, id, "assign", { ownerId: north.id });
    expect((await get(id, await w.signIn(north))).isMine).toBe(true);
    await tick();
    expect((await ownerOf(id)).owner_id).toBe(north.id);
    await w.owner.query("update cases set other_branch_id=null where id=$1", [id]);
    await tick();
    expect((await ownerOf(id)).owner_id).not.toBe(north.id);
  });
  test("يتطلب التحويل القراءة والعمل في الدور نفسه حتى عند التغطية، والخاصة للشركة وحدها", async () => {
    const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
    const privateId = await open(support, "complaint", { courierId: managerPerson.id });
    const admin = w.cookies.admin;
    await w.owner.query(`insert into roles(key,label,hint,permissions,grants,requires_mfa)
      values ('cases_only83','قضايا دون قراءة','',array['cases.work'],'{}',false);
      insert into role_scopes(role,scope) values ('cases_only83','branch'),('cases_only83','company')`);
    const missing = await w.addPerson("cases_only83", "branch", { branchId: w.basra.id });
    const hq = await w.addPerson("cases_only83", "company");
    const alternate = await w.addPerson("support", "branch", { branchId: w.najaf.id });
    const partialCover = await w.addPerson("support", "branch", { branchId: w.mosul.id });
    const goodCover = await w.addPerson("support", "branch", { branchId: w.mosul.id });
    await w.owner.query(
      `insert into branch_covers(user_id,role,branch_id,starts_on,ends_on,reason,given_by,given_by_name)
       select id,case when id=$1 then 'cases_only83' else 'support' end,$3,current_date-1,current_date+1,'تغطية الاختبار',$4,'مدير'
       from users where id in ($1,$2)`,
      [partialCover.id, goodCover.id, w.basra.id, managerPerson.id],
    );
    const list = async (caseId: number) =>
      (await w.must<CasePerson[]>(admin, "GET", `/api/cases/${caseId}/colleagues`)).map(
        (person) => person.id,
      );
    const eligible = await list(id);
    expect(eligible).toContain(alternate.id);
    expect(eligible).toContain(goodCover.id);
    for (const ownerId of [missing.id, hq.id, partialCover.id]) {
      expect(eligible).not.toContain(ownerId);
      expect((await step(admin, id, "assign", { ownerId })).statusCode).toBe(422);
    }
    const special = await list(privateId);
    for (const ownerId of [hq.id, alternate.id, goodCover.id]) {
      expect(special).not.toContain(ownerId);
      expect((await step(admin, privateId, "assign", { ownerId })).statusCode).toBe(422);
    }
    await mustStep(admin, id, "assign", { ownerId: goodCover.id });
    await tick();
    expect((await ownerOf(id)).owner_id).toBe(goodCover.id);
    // تظل القراءة بدوره الأصلي والعمل في تغطيته منفصلين، والخاصة لا تخرج من الإدارة.
    await w.owner.query("update cases set owner_id=$1 where id=$2", [partialCover.id, id]);
    await w.owner.query("update cases set owner_id=$1 where id=$2", [regionPerson.id, privateId]);
    await tick();
    expect((await ownerOf(id)).owner_id).not.toBe(partialCover.id);
    const privateOwner = await ownerOf(privateId);
    expect(privateOwner.level).toBe(3);
    expect(
      (await w.owner.query("select scope from users where id=$1", [privateOwner.owner_id])).rows,
    ).toEqual([{ scope: "company" }]);
  });
});

test("التغطية تسمح بالتحويل ولا تضيف شخصاً خارج النطاق إلى منتقي الشكوى", async () => {
  const id = await open(w.cookies.store, "incomplete_data", { number: await w.stored() });
  const covering = await w.addPerson("support", "branch", { branchId: w.mosul.id });
  await w.owner.query(
    `insert into branch_covers(user_id,role,branch_id,starts_on,ends_on,reason,given_by,given_by_name)
     values ($1,'support',$2,current_date-1,current_date+1,'تغطية البصرة',$3,'مدير')`,
    [covering.id, w.basra.id, managerPerson.id],
  );
  const find = (cookie: string) =>
    w.must<CasePerson[]>(cookie, "GET", `/api/case-people?q=${covering.phone}`);
  expect(await find(support)).toEqual([]);
  expect(await find(region)).toEqual([]);
  expect(await find(w.cookies.admin)).toMatchObject([{ id: covering.id }]);
  const forCharge = (phone: string) => `/api/case-people?purpose=charge&q=${phone}`;
  expect((await w.call(support, "GET", forCharge(covering.phone))).statusCode).toBe(403);
  expect(
    (await w.call(manager, "GET", `/api/case-people?purpose=other&q=${covering.phone}`)).statusCode,
  ).toBe(422);
  expect(await find(manager)).toEqual([]);
  expect(await w.must(manager, "GET", forCharge(covering.phone))).toMatchObject([
    { id: covering.id },
  ]);
  expect(await w.must(region, "GET", forCharge(covering.phone))).toMatchObject([
    { id: covering.id },
  ]);
  expect(await w.must(manager, "GET", forCharge(managerPerson.phone))).toEqual([]);
  expect(await w.must(manager, "GET", forCharge(w.people.najafDriver.phone))).toEqual([]);
  expect((await report(support, "complaint", { courierId: covering.id })).statusCode).toBe(422);
  const choices = await w.must<CasePerson[]>(
    manager,
    "GET",
    `/api/cases/${id}/colleagues?q=${covering.phone}`,
  );
  expect(choices).toMatchObject([{ id: covering.id }]);
});

test("توقف الموظف يخفيه من البحث ولا يمنع تسجيل بلاغ سابق بمعرّفه داخل النطاق", async () => {
  const past = await w.addPerson(
    "operations",
    "branch",
    { branchId: w.basra.id },
    { isActive: false },
  );
  expect(await w.must(support, "GET", `/api/case-people?q=${past.phone}`)).toEqual([]);
  expect((await report(support, "complaint", { courierId: past.id })).statusCode).toBe(201);
});
