import { randomUUID } from "node:crypto";
import type { EntriesToday, Shipment, ShipmentList } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

/** وصل بعد وصل: يُحفظ ويدخل المخزن ويُسند معاً، ويُعدّ لصاحبه، ويتراجع عنه */

let w: BranchWork;
let shop: number;
let supervisor: string;
let store: string;

beforeAll(async () => {
  w = await createBranchWork();
  ({ supervisor, store } = w.cookies);
  shop = (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: "متجر البصرة", phone: "07803333333", branchId: w.basra.id, address: null },
      ...{ goodsType: null, allowOpen: false },
    })
  ).id;
});
afterAll(() => w.close());

const bodyOf = (over: object = {}) => ({
  ...{ requestId: randomUUID(), merchantId: shop, storeId: null, reference: null },
  ...{ recipientName: null, recipientPhone: "07701234567", recipientPhone2: null },
  ...{ governorate: "basra", areaId: w.areas.ashar, address: "قرب الجسر", codAmount: 40_000 },
  ...{ declaredValue: null, pieces: 1, description: null, notes: null, allowOpen: false },
  ...over,
});
const enter = (cookie: string, over: object = {}) =>
  w.call(cookie, "POST", "/api/shipments/entries", bodyOf(over));
const mustEnter = async (cookie: string, over: object = {}) =>
  (await w.must<Shipment>(cookie, "POST", "/api/shipments/entries", bodyOf(over))).number;
const undo = (cookie: string, number: string, requestId: string = randomUUID()) =>
  w.call(cookie, "POST", `/api/shipments/${number}/undo-entry`, { requestId });
const today = (cookie: string) => w.must<EntriesToday>(cookie, "GET", "/api/shipments/entries");
const lastOf = (number: string, reference: string) => ({ number, reference, numbers: [number] });
const listOfMine = async (cookie: string) =>
  (
    await w.must<ShipmentList>(
      cookie,
      "GET",
      `/api/shipments?mine=true&createdFrom=${inDays(0)}&createdTo=${inDays(0)}`,
    )
  ).items.map(({ number }) => number);
const count = async (where: string, value: string) =>
  Number(
    (await w.owner.query<{ n: string }>(`select count(*) as n from ${where}`, [value])).rows[0]?.n,
  );
const planOf = async (number: string) =>
  (
    await w.owner.query<{ status: string; courier: string | null }>(
      "select status, planned_courier_id as courier from shipments where number = $1",
      [number],
    )
  ).rows[0];

test("الطرد الذي أمامه يدخل المخزن ويُسند إلى المثبت مع حفظه، وإعادة الإرسال لا تكرره", async () => {
  const courierId = w.people.courier.id;
  const { user } = await w.must<{ user: { id: string } }>(supervisor, "GET", "/api/auth/me");
  const body = bodyOf({ reference: "دفتر-1", isHere: true, courierId, expectedUserId: user.id });
  const changed = await enter(supervisor, { ...body, expectedUserId: randomUUID() });
  expect(changed.statusCode).toBe(409);
  expect(changed.json().code).toBe("work_changed");
  expect(await count("shipments where reference = $1", "دفتر-1")).toBe(0);
  const first = await w.call(supervisor, "POST", "/api/shipments/entries", body);
  expect(first.statusCode).toBe(201);
  const { number } = first.json<Shipment>();
  const other = randomUUID();
  const otherTotal = await w.call(
    supervisor,
    "GET",
    `/api/shipments/entries?expectedUserId=${other}`,
  );
  expect(otherTotal.statusCode).toBe(409);
  expect(otherTotal.json().code).toBe("work_changed");
  const otherUndo = await w.call(supervisor, "POST", `/api/shipments/${number}/undo-entry`, {
    requestId: randomUUID(),
    expectedUserId: other,
  });
  expect(otherUndo.statusCode).toBe(409);
  expect(otherUndo.json().code).toBe("work_changed");
  expect(await planOf(number)).toEqual({ status: "at_warehouse", courier: courierId });
  const again = await w.call(supervisor, "POST", "/api/shipments/entries", body);
  expect(again.json<Shipment>().number).toBe(number);
  expect(await count("shipments where reference = $1", "دفتر-1")).toBe(1);
  expect(
    await count("audit_log where action = 'courier.assigned' and after->>'shipment' = $1", number),
  ).toBe(1);
});

test("بلا مخزن تبقى عند تاجرها، والمخزن وحده يكفي موظفه", async () => {
  expect(await planOf(await mustEnter(store))).toEqual({ status: "new", courier: null });
  expect(await planOf(await mustEnter(store, { isHere: true }))).toMatchObject({
    status: "at_warehouse",
  });
});

test("ما لا يصح إسناده يرفض الوصل كله، فلا يبقى نصفه محفوظاً", async () => {
  const courierId = w.people.courier.id;
  const refused = async (cookie: string, over: object) => {
    const reference = `رفض-${randomUUID().slice(0, 8)}`;
    const res = await enter(cookie, { reference, courierId, isHere: true, ...over });
    expect(await count("shipments where reference = $1", reference)).toBe(0);
    return [res.statusCode, res.json<{ code: string }>().code];
  };
  const toMosul = { governorate: "nineveh", areaId: w.areas.mosul };
  expect(await refused(supervisor, toMosul)).toEqual([409, "not_there_yet"]);
  expect(await refused(supervisor, { areaId: null })).toEqual([409, "needs_area"]);
  expect(await refused(supervisor, { courierId: w.people.najafDriver.id })).toEqual([
    404,
    "not_found",
  ]);
  expect(await refused(supervisor, { isHere: false })).toEqual([422, "invalid"]);
  // يُدخل المخزن ولا يوزع
  expect(await refused(store, {})).toEqual([403, "forbidden"]);
  expect((await enter(w.cookies.witness)).statusCode).toBe(403);
  expect((await enter(w.cookies.najafStore)).statusCode).toBe(422);
});

test("فوق حمولة المندوب يُسأل أولاً، ومن وافق يُحفظ له", async () => {
  const courierId = w.people.courier2.id;
  await w.must(supervisor, "PUT", `/api/couriers/${courierId}/setup`, { load: 1, areaIds: [] });
  const over = { courierId, isHere: true };
  await mustEnter(supervisor, over);
  const asked = await enter(supervisor, over);
  expect([asked.statusCode, asked.json<{ code: string }>().code]).toEqual([409, "over_load"]);
  const number = await mustEnter(supervisor, { ...over, accepted: ["over_load"] });
  expect(await planOf(number)).toMatchObject({ courier: courierId });
});

test("عدد اليوم لصاحبه وحده ويفتح القائمة نفسها، والتراجع يخفضه ويعيد رقم الوصل", async () => {
  const cookie = w.cookies.manager;
  expect(await today(cookie)).toEqual({ count: 0, last: null });
  const first = await mustEnter(cookie, { reference: "ل-1" });
  const second = await mustEnter(cookie, {
    ...{ reference: "ل-2", isHere: true, courierId: w.people.courier.id },
  });
  await mustEnter(store, { reference: "لغيره" });
  expect(await today(cookie)).toEqual({ count: 2, last: lastOf(second, "ل-2") });
  expect(await listOfMine(cookie)).toEqual([second, first]);

  const requestId = randomUUID();
  expect((await undo(cookie, second, requestId)).statusCode).toBe(200);
  expect((await undo(cookie, second, requestId)).statusCode).toBe(200);
  expect(await planOf(second)).toEqual({ status: "cancelled", courier: null });
  expect(await today(cookie)).toEqual({ count: 1, last: lastOf(first, "ل-1") });
  expect(await listOfMine(cookie)).toEqual([first]);
  const { events } = await w.get(second);
  expect(events.filter(({ type }) => type === "cancel")).toMatchObject([
    { note: "أُدخلت خطأ، فتراجع عنها من أدخلها. كان رقم وصلها ل-2" },
  ]);
  // الوصل نفسه يُكتب من جديد
  await mustEnter(cookie, { reference: "ل-2" });
  expect((await today(cookie)).count).toBe(2);
});

test("لا يتراجع عما أدخله غيره، ولا عما أدخله أمس، ولا عما تغير بعده", async () => {
  const code = async (cookie: string, number: string) => {
    const res = await undo(cookie, number);
    return [res.statusCode, res.json<{ code: string }>().code];
  };
  const his = await mustEnter(store);
  expect(await code(supervisor, his)).toEqual([409, "not_yours"]);
  expect((await undo(w.cookies.witness, his)).statusCode).toBe(403);
  expect((await undo(w.cookies.mosulManager, his)).statusCode).toBe(404);

  await w.must(store, "PATCH", `/api/shipments/${his}`, { address: "قرب السوق" });
  expect(await code(store, his)).toEqual([409, "changed_since"]);

  const old = await mustEnter(store);
  await w.owner.query(
    `update shipment_entries set at = at - interval '1 day'
     where shipment_id = (select id from shipments where number = $1)`,
    [old],
  );
  expect(await code(store, old)).toEqual([409, "not_yours"]);

  const out = await mustEnter(supervisor, { isHere: true, courierId: w.people.courier.id });
  await w.goOut(w.people.courier, out);
  expect(await code(supervisor, out)).toEqual([409, "changed_since"]);
});

test("وصل بعدة طرود: تدخل المخزن وتُسند معاً، ويتراجع عنها كلها أو تبقى كلها", async () => {
  const cookie = w.cookies.manager;
  const courierId = w.people.courier.id;
  const part = { declaredValue: null, pieces: 1, description: null };
  const over = {
    ...{ reference: "طرود-1", isHere: true, courierId },
    moreParcels: [
      { ...part, codAmount: 60_000 },
      { ...part, codAmount: 20_000 },
    ],
  };
  const before = (await today(cookie)).count;
  const first = await mustEnter(cookie, over);
  const { siblings } = await w.get(first);
  const numbers = [first, ...siblings.map(({ number }) => number)];
  expect(numbers).toHaveLength(3);
  for (const number of numbers)
    expect(await planOf(number)).toEqual({ status: "at_warehouse", courier: courierId });
  expect(await today(cookie)).toEqual({
    count: before + 3,
    last: { number: first, reference: "طرود-1", numbers },
  });

  // ما ليس له لا يتراجع عنه من أي طرد، وما رُفض لا يذهب نصفه
  expect((await undo(supervisor, numbers[1] ?? "")).json()).toMatchObject({ code: "not_yours" });
  expect((await undo(cookie, first)).statusCode).toBe(200);
  for (const number of numbers)
    expect(await planOf(number)).toEqual({ status: "cancelled", courier: null });
  const [, bearer] = numbers;
  // لم تنتقل الأجرة إلى طرد يذهب بعد صاحبها
  expect((await w.get(bearer ?? "")).events.map(({ type }) => type)).not.toContain("edit");
  expect((await today(cookie)).count).toBe(before);

  // الوصل صالح من جديد، وما خرج طرد منه لا يُتراجع عن بقيته
  const again = await mustEnter(cookie, over);
  const [second] = (await w.get(again)).siblings;
  await w.goOut(w.people.courier, second?.number ?? "");
  expect((await undo(cookie, again)).json()).toMatchObject({ code: "changed_since" });
  expect(await planOf(again)).toMatchObject({ status: "at_warehouse" });
});

test("موظفان يكتبان الوصل نفسه معاً: يُحفظ لواحد، ويُقال للآخر إنه مستعمل", async () => {
  const same = { reference: "معاً-1" };
  const answers = await Promise.all([enter(store, same), enter(supervisor, same)]);
  expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  expect(answers.find(({ statusCode }) => statusCode === 409)?.json()).toMatchObject({
    fields: { reference: "رقم الوصل مستعمل لشحنة أخرى في هذا المتجر" },
  });
});

test("عدد اليوم وآخر وصل يطابقان قائمة الموظف بعد التراجع حتى تفرغ", async () => {
  const actor = await w.addPerson("operations", "branch", { branchId: w.basra.id });
  const cookie = await w.signIn(actor);
  const first = await mustEnter(cookie, { reference: "تكافؤ-1" });
  const second = await mustEnter(cookie, { reference: "تكافؤ-2" });
  await mustEnter(store, { reference: "تكافؤ-زميل" });

  const check = async (reference: string | null) => {
    const mine = await listOfMine(cookie);
    const [last] = mine;
    expect(await today(cookie)).toEqual({
      count: mine.length,
      last: last && reference ? lastOf(last, reference) : null,
    });
  };
  await check("تكافؤ-2");
  expect((await undo(cookie, second)).statusCode).toBe(200);
  await check("تكافؤ-1");
  expect((await undo(cookie, first)).statusCode).toBe(200);
  await check(null);
});

const receiptPath = (merchantId: number, reference: string, storeId?: number) => {
  const query = new URLSearchParams({ merchantId: String(merchantId), reference });
  if (storeId !== undefined) query.set("storeId", String(storeId));
  return `/api/shipments/entries/receipt?${query}`;
};
const receipt = (cookie: string, merchantId: number, reference: string, storeId?: number) =>
  w.must<{ number: string | null }>(cookie, "GET", receiptPath(merchantId, reference, storeId));

test("التحقق من الوصل يحفظ شكل الأرقام ويطابق التاجر ونطاق القراءة فقط", async () => {
  const reference = "٠٠١٢٣";
  const number = await mustEnter(store, { reference });
  const latin = await mustEnter(store, { reference: "00123" });
  expect(await receipt(w.cookies.witness, shop, reference)).toEqual({ number });
  expect(await receipt(supervisor, shop, "00123")).toEqual({ number: latin });
  expect(await receipt(supervisor, shop, "١٢٣")).toEqual({ number: null });
  expect(await receipt(w.cookies.admin, w.shop, reference)).toEqual({ number: null });
  expect(await receipt(w.cookies.mosulManager, shop, reference)).toEqual({ number: null });
  expect((await w.call(w.cookies.courier, "GET", receiptPath(shop, reference))).statusCode).toBe(
    403,
  );
});

test("تطابق أرقام الوصولات بين متجرين لا يخلطهما، ولا يختار متجراً عند غيابه", async () => {
  const merchantId = w.shop2;
  const createStore = async (name: string) =>
    (
      await w.must<{ id: number }>(w.cookies.admin, "POST", `/api/merchants/${merchantId}/stores`, {
        name,
        branchId: w.najaf.id,
        address: "شارع الروان",
      })
    ).id;
  const a = await createStore("متجر النخيل");
  const b = await createStore("متجر الورد");
  const cookie = w.cookies.najafStore;
  const reference = "ش-٣١";
  const number = await mustEnter(cookie, { merchantId, reference, storeId: a });
  const other = await mustEnter(cookie, { merchantId, reference, storeId: b });
  expect(await receipt(cookie, merchantId, reference, a)).toEqual({ number });
  expect(await receipt(cookie, merchantId, reference, b)).toEqual({ number: other });
  expect(await receipt(cookie, merchantId, reference)).toEqual({ number: null });
});

test("يرجع الطرد الأول ويحترم بقاء الوصل عند الإلغاء وتحرره عند التراجع", async () => {
  const reference = "ملغى-٣";
  const number = await mustEnter(store, {
    reference,
    moreParcels: [{ codAmount: 20_000, declaredValue: null, pieces: 1, description: null }],
  });
  expect(await receipt(store, shop, reference)).toEqual({ number });
  expect((await undo(store, number)).statusCode).toBe(200);
  expect(await receipt(store, shop, reference)).toEqual({ number: null });
  const again = await mustEnter(store, { reference });
  await w.mustAct(w.cookies.admin, again, "cancel", { note: "بطلب التاجر" });
  expect(await receipt(store, shop, reference)).toEqual({ number: again });
  expect((await enter(store, { reference })).statusCode).toBe(409);
});

const withoutRead = async (source: "operations" | "data_entry" = "operations") => {
  const role = `writer_${source}`;
  await w.owner.query(
    `insert into roles (key,label,hint,permissions,grants,requires_mfa)
     select $1,$2,hint,array_remove(permissions,'shipments.read'),grants,requires_mfa
     from roles where key=$3 on conflict (key) do nothing`,
    [role, source === "operations" ? "كاتب مخزن بلا قراءة" : "كاتب بلا قراءة", source],
  );
  await w.owner.query(
    "insert into role_scopes(role,scope) values ($1,'branch') on conflict do nothing",
    [role],
  );
  return w.signIn(await w.addPerson(role, "branch", { branchId: w.basra.id }));
};

test("صلاحيتا الكتابة والمخزن لا تكفيان للبحث برقم الوصل", async () => {
  const cookie = await withoutRead();
  const reference = "خاص-٥٨";
  await mustEnter(store, { reference });
  expect((await w.call(cookie, "GET", receiptPath(shop, reference))).statusCode).toBe(403);
});

test("كاتب المخزن بلا قراءة يحفظ ولا يعرض له عداد مضلل ولا يتراجع", async () => {
  const cookie = await withoutRead();
  const number = await mustEnter(cookie, { reference: "خاص-٥٩" });
  expect((await w.call(cookie, "GET", "/api/shipments/entries")).statusCode).toBe(403);
  expect((await undo(cookie, number)).statusCode).toBe(403);
  expect(await planOf(number)).toMatchObject({ status: "new" });
});

test("الكتابة بلا قراءة أو مخزن أو حمل لا تكفي لإنشاء وصل وإرجاعه", async () => {
  const cookie = await withoutRead("data_entry");
  const reference = "خاص-٦٠";
  expect((await enter(cookie, { reference })).statusCode).toBe(403);
  expect(await count("shipments where reference = $1", reference)).toBe(0);
});

test("نقل المتجر أثناء الكتابة يوقف كل الطرود ويقبل إعادة المحاولة بعد مراجعة المنشأ", async () => {
  const { admin, najafStore } = w.cookies;
  const merchantId = w.shop2;
  const { id: storeId } = await w.must<{ id: number }>(
    admin,
    "POST",
    `/api/merchants/${merchantId}/stores`,
    {
      name: "متجر ينتقل",
      branchId: w.najaf.id,
      address: null,
    },
  );
  const move = (branchId: number) => w.must(admin, "PATCH", `/api/stores/${storeId}`, { branchId });
  const reference = "نقل-٦١";
  const requestId = randomUUID();
  const draft = {
    requestId,
    merchantId,
    storeId,
    reference,
    moreParcels: [{ codAmount: 20_000, declaredValue: null, pieces: 1, description: null }],
  };
  const original = { ...draft, expectedOriginBranchId: w.najaf.id };
  await move(w.basra.id);

  // فرع التاجر السابق لا يعرف من فحص المنشأ إن كان تخمينه صحيحاً.
  const outside = await enter(najafStore, draft);
  expect(outside.statusCode).toBe(422);
  for (const expectedOriginBranchId of [w.najaf.id, w.basra.id]) {
    const denied = await enter(najafStore, { ...draft, expectedOriginBranchId });
    expect(denied.statusCode).toBe(outside.statusCode);
    expect(denied.json()).toEqual(outside.json());
  }

  const mismatch = await enter(admin, original);
  expect(mismatch.statusCode).toBe(409);
  expect(mismatch.json()).toMatchObject({ code: "origin_changed" });
  expect(await count("shipments where reference = $1", reference)).toBe(0);
  expect(await count("processed_requests where id = $1", requestId)).toBe(0);

  const reviewed = { ...draft, expectedOriginBranchId: w.basra.id };
  const number = await mustEnter(admin, reviewed);
  // فقد الرد ثم تغيّر المتجر مرة أخرى. المطلوب إعادة نفس النتيجة لا إنشاء طلب جديد.
  await move(w.najaf.id);
  expect(await mustEnter(admin, reviewed)).toBe(number);
  const { rows } = await w.owner.query<{ origin: number; parcel: number }>(
    "select origin_branch_id as origin, parcel_no as parcel from shipments where reference = $1 order by parcel_no",
    [reference],
  );
  expect(rows).toEqual([
    { origin: w.basra.id, parcel: 1 },
    { origin: w.basra.id, parcel: 2 },
  ]);
  expect(await count("processed_requests where id = $1", requestId)).toBe(1);
});

test("بلا متجر يطابق المنشأ فرع التاجر ويبقى إرسال الوصل القديم بلا فرع صالحاً", async () => {
  const reference = "منشأ-٦١";
  const mismatch = await enter(w.cookies.admin, { reference, expectedOriginBranchId: w.najaf.id });
  expect(mismatch.statusCode).toBe(409);
  expect(mismatch.json()).toMatchObject({ code: "origin_changed" });
  const number = await mustEnter(store, { reference });
  expect(await receipt(store, shop, reference)).toEqual({ number });
});
