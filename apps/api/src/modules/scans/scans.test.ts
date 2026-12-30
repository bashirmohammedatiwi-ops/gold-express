import { randomUUID } from "node:crypto";
import {
  addDays,
  isoDayOf,
  type MissingItem,
  type ScanSession,
  type ShipmentSummary,
  type TripDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let store: string;
let najafStore: string;

beforeAll(async () => {
  w = await createBranchWork();
  ({ store, najafStore } = w.cookies);
});
afterAll(() => w.close());

const session = (id: number, cookie = store) =>
  w.must<ScanSession>(cookie, "GET", `/api/scan-sessions/${id}`);
const waiting = async (id: number, cookie = store) =>
  (await w.must<MissingItem[]>(cookie, "GET", `/api/scan-sessions/${id}/waiting`)).map(
    ({ number }) => number,
  );
const close = (id: number, body: object = {}, cookie = store) =>
  w.call(cookie, "POST", `/api/scan-sessions/${id}/close`, {
    reportMissing: false,
    note: null,
    ...body,
  });
const openTrip = async (over: object = {}) =>
  (
    await w.must<{ id: number }>(najafStore, "POST", "/api/trips", {
      fromBranchId: w.najaf.id,
      toBranchId: w.basra.id,
      driverId: w.people.najafDriver.id,
      vehicle: "كيا 12345",
      expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
      isRelay: false,
      ...over,
    })
  ).id;
const trip = (id: number, cookie = najafStore) =>
  w.must<TripDetail>(cookie, "GET", `/api/trips/${id}`);

describe("المسحة", () => {
  test("تبدّل حساب المتصفح يوقف المسحة ولا يستهلك معرّفها", async () => {
    const number = await w.create();
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const requestId = randomUUID();
    const refused = await w.call(najafStore, "POST", `/api/scan-sessions/${id}/scans`, {
      requestId,
      code: number,
      expectedUserId: randomUUID(),
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe("work_changed");
    expect((await session(id, najafStore)).counters.scanned).toBe(0);
    expect((await w.scan(najafStore, id, number, { requestId })).scan.ok).toBe(true);
    expect((await close(id, {}, najafStore)).statusCode).toBe(200);
  });
  test("رقم مسحة واحد لا يعيد نجاح شحنة لغيرها أو لموظف آخر ولو في الجلسة نفسها", async () => {
    const first = await w.create({ reference: "O-109" });
    const next = await w.create();
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const second = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.najaf.id }),
    );
    const requestId = randomUUID();
    const retry = (code: string, cookie = najafStore, extra: object = {}) =>
      w.call(cookie, "POST", `/api/scan-sessions/${id}/scans`, { requestId, code, ...extra });
    const saved = await retry("o-١٠٩");
    expect(saved.json().scan).toMatchObject({ ok: true, code: first });
    expect((await retry(" O-109 ")).json().scan.id).toBe(saved.json().scan.id);
    for (const res of [
      await retry(next),
      await retry("O-109", second),
      await retry("O-109", najafStore, { otherTripId: 1 }),
      await retry("O-109", najafStore, { typedReason: "الملصق تالف" }),
    ]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe("request_reused");
    }
    expect((await session(id, najafStore)).counters.scanned).toBe(1);
    expect((await w.scan(najafStore, id, next)).scan.ok).toBe(true);
    expect((await close(id, {}, najafStore)).statusCode).toBe(200);
  });
  test("استئناف مسحة أقدم من الترقية يقبل وصل التاجر للشحنة نفسها فقط", async () => {
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const code = "OLD-R109";
    const number = await w.create({ reference: code });
    const requestId = randomUUID();
    const { scan } = await w.scan(najafStore, id, code, { requestId });
    expect(scan.code).toBe(number);
    await w.owner.query("update scans set request_code=null where request_id=$1", [requestId]);
    expect((await w.scan(najafStore, id, code, { requestId })).scan.id).toBe(scan.id);
    const wrong = await w.call(najafStore, "POST", `/api/scan-sessions/${id}/scans`, {
      code: "OLD-OTHER",
      requestId,
    });
    expect(wrong.statusCode).toBe(409);
    expect((await session(id, najafStore)).counters.scanned).toBe(1);
    expect((await close(id, {}, najafStore)).statusCode).toBe(200);
  });
  test("تسابق شحنتين على معرّف واحد يحرك الفائزة وحدها", async () => {
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const requestId = randomUUID();
    const numbers = [await w.create(), await w.create()];
    const sent = await Promise.all(
      numbers.map((code) =>
        w.call(najafStore, "POST", `/api/scan-sessions/${id}/scans`, { code, requestId }),
      ),
    );
    expect(sent.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await session(id, najafStore)).counters.scanned).toBe(1);
    const other = numbers[sent.findIndex((r) => r.statusCode === 409)] ?? "";
    expect((await w.scan(najafStore, id, other)).scan.ok).toBe(true);
    expect((await close(id, {}, najafStore)).statusCode).toBe(200);
  });
  test("تُسجل مرة واحدة ولو أُرسلت مراراً، والمكررة تُرفض بلا أن تُعد زائدة", async () => {
    const number = await w.create();
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const requestId = randomUUID();
    const same = await Promise.all(
      [1, 2, 3].map(() => w.scan(najafStore, id, number, { requestId })),
    );
    expect(new Set(same.map(({ scan }) => scan.id)).size).toBe(1);
    expect(same[0]?.scan).toMatchObject({ ok: true, place: { kind: "transfer", name: "البصرة" } });
    const again = await w.scan(najafStore, id, number);
    expect(again.scan.reason).toBe("already_scanned");
    expect(again.counters).toMatchObject({ scanned: 1, extra: 0 });
  });

  test("لا تنتظر من يكتب مالاً يشير إلى الشحنة، فلا يتوقف الاثنان", async () => {
    const number = await w.create();
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    await w.owner.query("begin");
    await w.owner.query("select 1 from shipments where number = $1 for key share", [number]);
    const scanned = w.scan(najafStore, id, number).then(({ scan }) => scan.ok);
    const waited = new Promise((done) => setTimeout(() => done("waited"), 3000));
    const first = await Promise.race([scanned, waited]);
    await w.owner.query("commit");
    expect(first).toBe(true);
  });

  test("ضياع سؤال الوصل وتغيّر الاختيارات لا ينفّذ الاستلام بدل الموظف", async () => {
    const number = await w.create({ reference: "INV-111" });
    const second = await w.create({ reference: "INV-111", merchantId: w.shop2 });
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const requestId = randomUUID();
    const repeat = () => w.scan(najafStore, id, "INV-111", { requestId });
    const first = await repeat();
    expect(first.choices).toHaveLength(2);
    await w.owner.query("update shipments set reference=null where number=$1", [second]);
    const again = await repeat();
    expect(again.choices).toBeUndefined();
    expect(again.scan.id).toBe(first.scan.id);
    expect(again.scan.message).toContain("امسح");
    expect(again.counters).toEqual(first.counters);
    expect((await w.get(number)).status).toBe("new");
    expect((await w.scan(najafStore, id, number)).scan.ok).toBe(true);
  });

  test("تقبل أرقاماً عربية ورقم وصل التاجر، وترفض ما لا تعرفه وتقول أين هو", async () => {
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const arabic = (await w.create()).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d);
    expect((await w.scan(najafStore, id, ` ${arabic} `)).scan.ok).toBe(true);
    await w.create({ reference: "INV-7" });
    expect((await w.scan(najafStore, id, "inv-7")).scan.ok).toBe(true);
    await w.create({ reference: "INV-8" });
    await w.create({ reference: "INV-8", merchantId: w.shop2 });
    const requestId = randomUUID();
    const both = await w.scan(najafStore, id, "INV-8", { requestId });
    expect.soft(await w.scan(najafStore, id, "inv-٨", { requestId })).toEqual(both);
    expect(both).toMatchObject({ scan: { reason: "choose_parcel" }, choices: [{}, {}] });
    expect((await w.scan(najafStore, id, "999")).scan.reason).toBe("unknown_code");

    const mosul = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.mosul.id }),
    );
    const there = await w.openSession(mosul, "receive", {}, w.mosul);
    const foreign = await w.scan(mosul, there, await w.stored());
    expect(foreign.scan).toMatchObject({
      reason: "other_branch",
      message: expect.stringContaining("البصرة"),
    });
    expect(foreign.counters.extra).toBe(1);
  });

  test("تُمسح برقمها القديم، وإن شابه رقماً من أرقامنا سأل الماسح أيهما في يده", async () => {
    const old = (number: string, oldNumber: string) =>
      w.owner.query("update shipments set old_number = $2 where number = $1", [number, oldNumber]);
    const [moved, ours, twin] = [await w.create(), await w.create(), await w.create()];
    await old(moved, "J-5512");
    await old(twin, ours);
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    expect((await w.scan(najafStore, id, "j-5512")).scan).toMatchObject({
      ok: true,
      code: moved,
    });

    const asked = await w.scan(najafStore, id, ours);
    expect(asked.scan.reason).toBe("choose_parcel");
    expect(asked.choices?.map(({ number }) => number)).toEqual([ours, twin]);
    const picked = asked.choices?.[1]?.code ?? "";
    expect((await w.scan(najafStore, id, picked)).scan).toMatchObject({ ok: true, code: twin });

    // في فرع آخر: يعرف أين هي من رقمها القديم أيضاً
    const mosul = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.mosul.id }),
    );
    const there = await w.openSession(mosul, "receive", {}, w.mosul);
    expect((await w.scan(mosul, there, "J-5512")).scan.message).toContain("النجف");
    const found = await w.must<{ items: ShipmentSummary[] }>(
      najafStore,
      "GET",
      "/api/shipments?q=J-5512",
    );
    expect(found.items.map(({ number }) => number)).toEqual([moved]);
  });

  test("وصل تاجر يساوي رقماً قديماً أو رقماً لنا: يسأل ولا يختار", async () => {
    const [moved, sold] = [await w.create(), await w.create({ reference: "12345" })];
    await w.owner.query("update shipments set old_number = '12345' where number = $1", [moved]);
    const sameAsOurs = await w.create({ reference: sold });
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const askedFor = async (code: string) =>
      (await w.scan(najafStore, id, code)).choices?.map(({ number }) => number);
    expect(await askedFor("12345")).toEqual([moved, sold]);
    expect(await askedFor(sold)).toEqual([sold, sameAsOurs]);

    // سُلّمت من زمن وبقي وصلها عليها: المفتوحة وحدها أمامه
    await w.owner.query("update shipments set status = 'delivered' where number = $1", [sold]);
    expect((await w.scan(najafStore, id, "12345")).scan).toMatchObject({ ok: true, code: moved });
  });

  test("فرع يعمل بنظامين: وصل يشبه ملصقاً قديماً لا يحرك شيئاً قبل أن يؤكد الاسم", async () => {
    const number = await w.create({ reference: "8842" });
    const id = await w.openSession(najafStore, "receive", {}, w.najaf);
    const setStage = (stage: string) =>
      w.owner.query("update branches set stage = $2 where id = $1", [w.najaf.id, stage]);
    const statusOf = async () =>
      (await w.owner.query("select status from shipments where number = $1", [number])).rows[0]
        .status;
    let asked = 0;
    for (const stage of ["alongside", "handover"]) {
      await setStage(stage);
      const requestId = randomUUID();
      const first = await w.scan(najafStore, id, "8842", { requestId });
      expect.soft(await w.scan(najafStore, id, "8842", { requestId })).toEqual(first);
      const { scan, choices, counters } = first;
      asked = counters.extra;
      expect(scan).toMatchObject({ ok: false, reason: "is_it_this" });
      expect(choices).toEqual([
        expect.objectContaining({ code: `=${number}`, recipientName: "أم حسين" }),
      ]);
    }
    expect(await statusOf()).toBe("new");
    const picked = await w.scan(najafStore, id, `=${number}`);
    expect(picked.scan).toMatchObject({ ok: true, code: number });
    // أجاب عن السؤال، فلم يبق أمامه شيء مرفوض
    expect(picked.counters.extra).toBe(asked - 1);

    // ملصقنا لا يُسأل عنه، ولا الوصل بعد أن ينتهي القديم
    const labelled = await w.create();
    expect((await w.scan(najafStore, id, labelled)).scan.ok).toBe(true);
    await setStage("working");
    await w.create({ reference: "8843" });
    expect((await w.scan(najafStore, id, "8843")).scan.ok).toBe(true);
  });

  test("رقمنا لشحنة فرع آخر وله توأم قديم هنا: يعرف الفرع، ولا يعرف صاحبها", async () => {
    const [away, twin] = [await w.stored(), await w.create()];
    await w.owner.query("update shipments set old_number = $2 where number = $1", [twin, away]);
    const mosul = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.mosul.id }),
    );
    await w.owner.query("update shipments set destination_branch_id = $2 where number = $1", [
      twin,
      w.mosul.id,
    ]);
    const id = await w.openSession(mosul, "receive", {}, w.mosul);
    const requestId = randomUUID();
    const asked = await w.scan(mosul, id, away, { requestId });
    expect(asked.scan.reason).toBe("choose_parcel");
    expect(asked.choices).toEqual([
      expect.objectContaining({ number: twin, branchName: null }),
      {
        ...{ code: `=${away}`, number: away, branchName: expect.stringContaining("البصرة") },
        ...{ recipientName: null, merchantName: null },
      },
    ]);
    expect(await w.scan(mosul, id, away, { requestId })).toEqual(asked);
    // خرجت الشحنة الأخرى من نطاقه بين الجوابين. لا تبقى أسماء الأمس في سؤال اليوم.
    await w.owner.query("update shipments set destination_branch_id = $2 where number = $1", [
      twin,
      w.basra.id,
    ]);
    const now = await w.scan(mosul, id, away, { requestId });
    expect(now.choices).toHaveLength(2);
    for (const choice of now.choices ?? []) {
      expect(choice).toMatchObject({ recipientName: null, merchantName: null });
    }
    const picked = await w.scan(mosul, id, `=${away}`);
    expect(picked.scan).toMatchObject({ reason: "other_branch", code: away });
  });

  test("العمل المفتوح يكمله زميله، ولا يصل إليه فرع آخر ولا من لا يعمل في المخزن", async () => {
    const first = await w.openSession(store, "receive");
    expect(await w.openSession(w.cookies.manager, "receive")).toBe(first);
    const url = `/api/scan-sessions/${first}`;
    expect((await w.call(najafStore, "GET", url)).statusCode).toBe(404);
    const body = { kind: "receive", branchId: w.basra.id };
    const by = (cookie: string) => w.call(cookie, "POST", "/api/scan-sessions", body);
    expect((await by(w.cookies.witness)).statusCode).toBe(403);
    expect((await by(w.cookies.courier)).statusCode).toBe(403);
    expect((await by(najafStore)).statusCode).toBe(422);
    expect((await close(first)).statusCode).toBe(200);
    const after = await w.call(store, "POST", `${url}/scans`, {
      requestId: randomUUID(),
      code: "1",
    });
    expect(after.json().code).toBe("session_closed");
  });

  test("عمل أمس لا يختلط بعمل اليوم", async () => {
    const yesterday = await w.openSession(store, "receive");
    await w.passDays(1);
    const today = await w.openSession(store, "receive");
    expect(today).not.toBe(yesterday);
    expect((await session(yesterday)).closedAt).not.toBeNull();
  });
});

describe("الرحلة والكيس", () => {
  test("كيس يُملأ ويُغلق ويُحمَّل بمسحة، ويُفتح ويُمسح ما فيه عند الوصول", async () => {
    const inBag = [await w.stored({}, w.najaf), await w.stored({}, w.najaf)];
    const loose = await w.stored({}, w.najaf);
    const mosul = await w.stored({ governorate: "nineveh", areaId: w.areas.mosul }, w.najaf);
    const { id: bagId, code } = await w.must<{ id: number; code: string }>(
      najafStore,
      "POST",
      "/api/bags",
      { fromBranchId: w.najaf.id, toBranchId: w.basra.id },
    );
    const filling = await w.openSession(najafStore, "bag", { bagId }, w.najaf);
    expect((await close(filling, {}, najafStore)).json().code).toBe("bag_empty");
    for (const number of inBag) await w.scan(najafStore, filling, number);
    expect((await w.scan(najafStore, filling, mosul)).scan.reason).toBe("other_destination");

    const tripId = await openTrip();
    const loading = await w.openSession(najafStore, "load", { tripId }, w.najaf);
    expect((await w.scan(najafStore, loading, code)).scan.reason).toBe("bag_open");
    expect((await close(filling, {}, najafStore)).statusCode).toBe(200);
    expect((await w.scan(najafStore, loading, inBag[0] ?? "")).scan.reason).toBe("in_bag");
    expect((await w.scan(najafStore, loading, code)).scan).toMatchObject({ ok: true, count: 2 });
    expect((await w.scan(najafStore, loading, code)).scan.reason).toBe("already_scanned");
    expect((await w.scan(najafStore, loading, mosul)).scan.reason).toBe("other_destination");
    expect((await w.scan(najafStore, loading, loose)).counters.scanned).toBe(3);
    expect(await w.get(loose)).toMatchObject({ status: "in_transit", holderType: "courier" });

    await w.must(najafStore, "POST", `/api/trips/${tripId}/leave`);
    const late = await w.scan(najafStore, loading, await w.stored({}, w.najaf));
    expect(late.scan.reason).toBe("trip_left");

    const arriving = await w.openSession(store, "arrive", { tripId });
    expect((await session(arriving)).counters).toMatchObject({ expected: 3, missing: 3 });
    expect((await w.scan(store, arriving, code)).scan).toMatchObject({ ok: true, count: 0 });
    for (const number of inBag) expect((await w.scan(store, arriving, number)).scan.ok).toBe(true);
    expect(await waiting(arriving)).toEqual([loose]);
    expect((await w.scan(store, arriving, await w.stored())).scan.reason).toBe("not_on_trip");
    expect((await trip(tripId)).status).toBe("arrived");

    const finish = (note: string | null) =>
      w.call(store, "POST", `/api/trips/${tripId}/close`, { note });
    expect((await finish(null)).statusCode).toBe(422);
    expect((await finish("السائق يقول إنها لم تُحمَّل")).json()).toEqual({ missing: 1 });
    expect(await trip(tripId)).toMatchObject({
      status: "closed",
      loaded: 3,
      arrived: 2,
      missing: 1,
    });
    expect((await w.scan(store, arriving, loose)).scan.ok).toBe(true);
    expect(await trip(tripId)).toMatchObject({ arrived: 3, missing: 0 });
  });

  test("شحنة لا تذهب مع الكيس تُذكر برقمها، وتُخرج منه بالمسح فيُحمَّل الباقي", async () => {
    const [good, returned, moved] = [
      await w.stored({}, w.najaf),
      await w.stored({}, w.najaf),
      await w.stored({}, w.najaf),
    ];
    const { id: bagId, code } = await w.must<{ id: number; code: string }>(
      najafStore,
      "POST",
      "/api/bags",
      { fromBranchId: w.najaf.id, toBranchId: w.basra.id },
    );
    const filling = await w.openSession(najafStore, "bag", { bagId }, w.najaf);
    for (const number of [good, returned, moved]) await w.scan(najafStore, filling, number);
    expect((await close(filling, {}, najafStore)).statusCode).toBe(200);
    await w.owner.query(`update shipments set direction = 'return' where number = $1`, [returned]);
    await w.owner.query(`update shipments set destination_branch_id = $1 where number = $2`, [
      w.mosul.id,
      moved,
    ]);
    const tripId = await openTrip();
    const loading = await w.openSession(najafStore, "load", { tripId }, w.najaf);
    const { scan } = await w.scan(najafStore, loading, code);
    expect(scan.reason).toBe("bag_stuck");
    for (const number of [returned, moved]) expect(scan.message).toContain(number);
    expect(scan.message).not.toContain(good);

    const removing = { kind: "unbag", branchId: w.najaf.id, bagId };
    expect((await w.call(najafStore, "POST", "/api/scan-sessions", removing)).statusCode).toBe(409);
    await w.must(najafStore, "POST", `/api/bags/${bagId}/unseal`);
    const out = await w.openSession(najafStore, "unbag", { bagId }, w.najaf);
    for (const number of [returned, moved]) {
      expect((await w.scan(najafStore, out, number)).scan.ok).toBe(true);
    }
    expect((await w.scan(najafStore, out, moved)).scan.reason).toBe("not_in_bag");
    const again = await w.openSession(najafStore, "bag", { bagId }, w.najaf);
    expect((await close(again, {}, najafStore)).statusCode).toBe(200);
    expect((await w.scan(najafStore, loading, code)).scan).toMatchObject({ ok: true, count: 1 });
  });

  test("مسحة وصول وإغلاق الرحلة في اللحظة نفسها لا يتعارضان", async () => {
    for (let round = 0; round < 8; round++) {
      const number = await w.stored({}, w.najaf);
      const tripId = await openTrip();
      const loading = await w.openSession(najafStore, "load", { tripId }, w.najaf);
      await w.scan(najafStore, loading, number);
      await w.must(najafStore, "POST", `/api/trips/${tripId}/leave`);
      const arriving = await w.openSession(store, "arrive", { tripId });
      const [arrived, closed] = await Promise.all([
        w.scan(store, arriving, number),
        w.call(store, "POST", `/api/trips/${tripId}/close`, { note: "لم تصل" }),
      ]);
      expect(arrived.scan.ok).toBe(true);
      expect(closed.statusCode).toBe(200);
    }
  });

  test("ما يُنزل قبل الانطلاق يخرج من المنفيست، والرحلة لا تُلغى وفيها شحنات", async () => {
    const number = await w.stored({}, w.najaf);
    const tripId = await openTrip();
    await w.scanAll(najafStore, "load", [number], { tripId }, w.najaf);
    const cancel = () => w.call(najafStore, "POST", `/api/trips/${tripId}/cancel`, { note: "عطل" });
    expect((await cancel()).json().code).toBe("trip_loaded");
    await w.mustAct(najafStore, number, "unload");
    expect((await trip(tripId)).loaded).toBe(0);
    expect((await w.get(number)).status).toBe("at_warehouse");
    expect((await cancel()).statusCode).toBe(200);
  });

  test("الرحلة المارة تأخذ شحنات ما بعدها، ويراها فرعاها وحدهما", async () => {
    const mosul = await w.stored({ governorate: "nineveh", areaId: w.areas.mosul }, w.najaf);
    const tripId = await openTrip({ isRelay: true });
    expect((await w.scanAll(najafStore, "load", [mosul], { tripId }, w.najaf)).ok).toBe(true);
    const url = `/api/trips/${tripId}`;
    expect((await w.call(store, "GET", url)).statusCode).toBe(200);
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
    const arrived = await w.scanAll(store, "arrive", [mosul], { tripId });
    expect(arrived.place).toEqual({ kind: "transfer", name: "الموصل" });
  });
});

describe("الجرد", () => {
  test("لا ينتهي وفيه ما لم يُمسح إلا ببلاغ عن فقدانه، والظاهر بعدها تُغلق قضيته", async () => {
    await w.owner.query("update shipments set status = 'cancelled' where status = 'at_warehouse'");
    const [here, gone] = [await w.stored(), await w.stored()];
    const elsewhere = await w.stored({}, w.najaf);
    const id = await w.openSession(store, "stocktake");
    await w.owner.query("update shipments set status_changed_at = now() - interval '1 hour'");
    const seen = await w.scan(store, id, here);
    expect(seen.counters).toEqual({ expected: 2, scanned: 1, missing: 1, extra: 0 });
    expect((await w.scan(store, id, elsewhere)).scan.reason).toBe("elsewhere");
    const newcomer = await w.stored();
    await w.owner.query("update shipments set status_changed_at = now() where number = $1", [
      newcomer,
    ]);
    expect(await waiting(id)).toEqual([gone]);

    expect((await close(id)).json().code).toBe("stocktake_incomplete");
    expect((await close(id, { reportMissing: true, note: "بحثنا في الرفوف" })).json()).toEqual({
      missing: 1,
    });
    const next = await w.openSession(store, "stocktake");
    expect(await waiting(next)).not.toContain(gone);
    expect((await w.scan(store, next, gone)).scan.ok).toBe(true);
    const open = await w.must<{ items: object[] }>(
      w.cookies.manager,
      "GET",
      "/api/cases?open=true",
    );
    expect(open.items).toEqual([]);
  });
});

describe("تسليم الراجع", () => {
  test("يُسلَّم لصاحبه وحده", async () => {
    const [mine, other] = [
      await w.stored({}, w.najaf),
      await w.stored({ merchantId: w.shop2 }, w.najaf),
    ];
    await w.owner.query("update shipments set direction = 'return' where number = any($1)", [
      [mine, other],
    ]);
    const id = await w.openSession(najafStore, "to_merchant", { merchantId: w.shop }, w.najaf);
    expect(await waiting(id, najafStore)).toEqual([mine]);
    expect((await w.scan(najafStore, id, other)).scan.reason).toBe("other_merchant");
    expect((await w.scan(najafStore, id, mine)).scan.ok).toBe(true);
    // خرجت من الرف، ولا تصير عنده إلا بعد أن يؤكدها
    expect(await waiting(id, najafStore)).toEqual([]);
    expect((await w.get(mine)).status).toBe("at_warehouse");
  });
});

test("مفقودة ظهرت في فرع آخر: يعرف من مسحها أنهم يبحثون عنها", async () => {
  const mosul = await w.signIn(await w.addPerson("operations", "branch", { branchId: w.mosul.id }));
  const lost = await w.stored();
  await w.mustAct(w.cookies.manager, lost, "declare_lost", { note: "محضر" });
  const id = await w.openSession(mosul, "stocktake", {}, w.mosul);
  expect((await w.scan(mosul, id, lost)).scan).toMatchObject({
    reason: "other_branch",
    message: expect.stringContaining("مفقودة"),
  });
});

test("مؤجلة تُمسح قبل موعدها: يُسأل عنها، وتخرج إذا مُسحت ثانية قصداً", async () => {
  const number = await w.stored();
  const tomorrow = addDays(isoDayOf(new Date()), 1);
  await w.owner.query("update shipments set postponed_to = $2 where number = $1", [
    ...[number, tomorrow],
  ]);
  const id = await w.openSession(w.cookies.store, "go_out", { courierId: w.people.courier.id });
  const scan = async () => (await w.scan(w.cookies.store, id, number)).scan;
  expect(await scan()).toMatchObject({
    reason: "before_its_date",
    message: expect.stringContaining("امسحها ثانية"),
  });
  // قرأها القارئ مرتين في لحظتها
  expect((await scan()).reason).toBe("before_its_date");
  expect((await w.get(number)).postponedTo).toBe(tomorrow);
  await w.owner.query("update scans set at = at - interval '5 seconds' where session_id = $1", [
    id,
  ]);
  expect((await scan()).ok).toBe(true);
});
