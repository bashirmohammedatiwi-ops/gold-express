import { randomUUID } from "node:crypto";
import type {
  Case,
  CourierAppDay,
  CourierErrands,
  Handover,
  HandoverList,
  OwnHandover,
  OwnHandoverList,
  OwnHandoverWork,
  OwnParcel,
  OwnShipment,
  PickupList,
} from "@dahab/shared";
import { Client } from "pg";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { OWNER_URL } from "../../../test/env.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let karrada: number;
let mansour: number;
let owner: Device;
let packing: Device;
let entry: Device;
let courier: string;
let courier2: string;
let courierId: string;
let supervisor: string;
const OWNER = "07801111111";
let next = 0;

const store = async (name: string) =>
  (
    await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
      ...{ name, branchId: b.najaf.id, address: "شارع الروان" },
    })
  ).id;
const hire = async (job: string, storeIds: number[], over: object = {}) => {
  const phone = `0783${String(3_000_000 + next++)}`;
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  await owner.must("POST", "team", {
    ...{ fullName: `${job} ${next}`, phone, job, storeIds, onlyOwn: false },
    ...{ code: app.codeOf(OWNER), ...over },
  });
  return app.join(phone);
};
const create = async (storeId: number | null = karrada, by = owner) =>
  (
    await by.must<OwnShipment>("POST", "shipments", {
      ...{ requestId: randomUUID(), storeId, reference: null, recipientName: "رنا جبار" },
      ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
      ...{ areaId: b.areas.ashar, address: "قرب الجامع", codAmount: 45_000, declaredValue: null },
      ...{ pieces: 1, description: null, notes: null, allowOpen: false },
    })
  ).number;

const work = (by: Device) => by.must<OwnHandoverWork>("GET", "handover-work");
const placeOf = async (by: Device, storeId: number | null) =>
  (await work(by)).places.find((place) => place.storeId === storeId);
const ask = async (by: Device, storeId: number | null = karrada, over: object = {}) => {
  const time = (await placeOf(by, storeId))?.times[0];
  return by.call("POST", "pickups", {
    ...{ requestId: randomUUID(), storeId, note: null, day: time?.day, part: time?.part },
    ...over,
  });
};
const answer = (by: Device, id: number, count: number, over: object = {}) =>
  by.call("POST", `handovers/${id}/answer`, { agrees: true, count, flaws: [], ...over });

const count = async (cookie = courier, storeId: number | null = karrada) =>
  (await b.must<{ id: number }>(cookie, "POST", "/api/handovers", { merchantId: b.shop, storeId }))
    .id;
const take = (id: number, code: string, cookie = courier) =>
  b.call(cookie, "POST", `/api/handovers/${id}/items`, { code });
const step = (id: number, name: string, payload: object = {}, cookie = courier) =>
  b.call(cookie, "POST", `/api/handovers/${id}/${name}`, payload);
/** المندوب عدّ وأرسل، والتاجر لم يجب بعد */
const counted = async (...numbers: string[]) => {
  const id = await count();
  for (const number of numbers) expect((await take(id, number)).statusCode).toBe(200);
  expect((await step(id, "send")).statusCode).toBe(200);
  return id;
};
const errands = async (): Promise<CourierErrands> =>
  (await b.must<CourierAppDay>(courier, "GET", "/api/courier-app/day")).errands;
const statusOf = async (number: string) => (await b.get(number)).status;

const returning = async (storeId: number | null = karrada) => {
  const number = await create(storeId);
  await b.owner.query(
    `update shipments set status = 'at_warehouse', direction = 'return', holder_type = 'branch'
     where number = $1`,
    [number],
  );
  return number;
};
/** المخزن مسح رواجع التاجر وأنهى المسح. يعيد كشوفها المفتوحة */
const sendBack = async (...numbers: string[]) => {
  const { najafStore } = b.cookies;
  const subject = { merchantId: b.shop };
  const session = await b.openSession(najafStore, "to_merchant", subject, b.najaf);
  for (const number of numbers) {
    expect((await b.scan(najafStore, session, number)).scan).toMatchObject({ ok: true });
  }
  const end = { reportMissing: false, note: null };
  await b.must(najafStore, "POST", `/api/scan-sessions/${session}/close`, end);
  const url = `/api/handovers?kind=return&branchId=${b.najaf.id}`;
  return (await b.must<HandoverList>(najafStore, "GET", url)).items;
};
/** من تسأله القضية التي فُتحت على هذه الشحنة */
const heldBy = async (number: string): Promise<string> => {
  const { rows } = await b.owner.query(
    "select held_by_id from cases where shipment_id = (select id from shipments where number = $1)",
    [number],
  );
  return only(rows).held_by_id;
};
const only = <T>(items: T[]): T => {
  expect(items).toHaveLength(1);
  return items[0] as T;
};

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  karrada = await store("الكرادة");
  mansour = await store("المنصور");
  owner = await app.join(OWNER);
  packing = await hire("packing", [karrada]);
  entry = await hire("order_entry", [karrada]);
  const person = await b.addPerson("courier", "branch", { branchId: b.najaf.id });
  courierId = person.id;
  courier = await b.signIn(person);
  courier2 = await b.signIn(b.people.najafDriver);
  supervisor = await b.signIn(await b.addPerson("supervisor", "branch", { branchId: b.najaf.id }));
});
beforeEach(async () => {
  await b.owner.query("delete from handover_items");
  await b.owner.query("delete from pickup_misses");
  await b.owner.query("delete from pickups");
  await b.owner.query("delete from handovers");
  await b.owner.query("update shipments set status = 'cancelled' where status <> 'cancelled'");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("طلب المندوب", () => {
  test("يختار من المواعيد المعروضة، ولا يُفتح طلبان لمكان واحد، والإعادة لا تكرره", async () => {
    await create();
    const requestId = randomUUID();
    expect((await ask(packing, karrada, { requestId })).statusCode).toBe(201);
    expect((await ask(packing, karrada, { requestId })).statusCode).toBe(201);
    expect((await ask(owner)).json().code).toBe("already_asked");
    expect((await placeOf(packing, karrada))?.pickup).toMatchObject({ mayChange: true });
    expect((await ask(owner, mansour, { day: "2020-01-01" })).statusCode).toBe(422);
  });

  test("موظف الكرادة لا يطلب للمنصور، ومن يدخل الطلبات لا يطلب مندوباً", async () => {
    await create(mansour);
    const [time] = (await placeOf(owner, mansour))?.times ?? [];
    const asked = await ask(packing, mansour, { day: time?.day, part: time?.part });
    expect(asked.statusCode).toBe(404);
    expect((await work(packing)).places).toEqual([]);
    expect((await entry.call("GET", "handover-work")).statusCode).toBe(403);
  });

  test("من يرى شحناته وحدها لا يؤكد عدداً فيه شحنات غيره", async () => {
    const own = await hire("packing", [karrada], { onlyOwn: true });
    const id = await counted(await create());
    expect(await work(own)).toEqual({
      ...{ places: [], confirms: [], packing: [], toCheck: [], returning: 0 },
    });
    expect((await own.call("GET", `handovers/${id}`)).statusCode).toBe(404);
    expect((await answer(own, id, 1)).statusCode).toBe(404);
  });

  test("بعد خروج المندوب لا يغيّره التاجر، ومن لم يستلم يعيده إلى الفرع بسببه", async () => {
    await create();
    const { id } = (await ask(packing)).json<{ id: number }>();
    const { najafStore } = b.cookies;
    const branch = `/api/pickups?branchId=${b.najaf.id}`;
    await b.must(najafStore, "PUT", `/api/pickups/${id}/courier`, { courierId });
    expect((await b.call(courier2, "POST", `/api/pickups/${id}/set-out`)).statusCode).toBe(409);
    await b.must(courier, "POST", `/api/pickups/${id}/set-out`);
    // تكرار طلب الإسناد بعد خروج المندوب لا يعيده إلى ما قبل الخروج.
    await b.must(najafStore, "PUT", `/api/pickups/${id}/courier`, { courierId });
    expect((await packing.call("POST", `pickups/${id}/cancel`)).json().code).toBe("on_way");
    const mine = await errands();
    expect(only(mine.pickups)).toMatchObject({ id, count: 1, storeName: "الكرادة" });

    await b.must(courier, "POST", `/api/pickups/${id}/miss`, { reason: "closed" });
    const row = only((await b.must<PickupList>(najafStore, "GET", branch)).items);
    expect(row).toMatchObject({ status: "waiting", courierId: null, missed: "closed" });
    expect((await placeOf(packing, karrada))?.pickup?.missed).toBe("المكان مغلق");
    expect((await packing.call("POST", `pickups/${id}/cancel`)).statusCode).toBe(200);
  });

  test("بلا مندوب: ينبه عليه الفرع قبل أن يفوت موعده، ويختفي التنبيه عندما يُسند", async () => {
    await create();
    const { id } = (await ask(packing)).json<{ id: number }>();
    await b.owner.query("update pickups set due_at = now() + interval '1 hour'");
    const open = async () =>
      (
        await b.must<{ kind: string; count: number }[]>(
          b.cookies.admin,
          "GET",
          `/api/branch-alerts?branchId=${b.najaf.id}`,
        )
      )
        .filter(({ kind }) => kind.endsWith("_pickups"))
        .map(({ kind, count }) => [kind, count]);
    expect(await open()).toEqual([["open_pickups", 1]]);
    await b.must(b.cookies.najafStore, "PUT", `/api/pickups/${id}/courier`, { courierId });
    expect(await open()).toEqual([]);
  });

  test("فات موعده: يظهر متأخراً في قائمة الفرع وتنبيهاته، ولا يراه فرع آخر", async () => {
    await create();
    const { id } = (await ask(packing)).json<{ id: number }>();
    await b.owner.query("update pickups set due_at = now() - interval '1 hour'");
    const late = (cookie: string, branch: { id: number }) =>
      b.must<PickupList>(cookie, "GET", `/api/pickups?view=late&branchId=${branch.id}`);
    expect(only((await late(b.cookies.admin, b.najaf)).items)).toMatchObject({ id, isLate: true });
    expect((await late(b.cookies.manager, b.najaf)).items).toEqual([]);
    const alerts = await b.must<{ kind: string; count: number }[]>(
      b.cookies.admin,
      "GET",
      `/api/branch-alerts?branchId=${b.najaf.id}`,
    );
    expect(alerts.find(({ kind }) => kind === "late_pickups")?.count).toBe(1);
  });
});

describe("العد عند التاجر", () => {
  test("يعدّ طروده بكاميرته: ما جُهز في متجره وحده، وبكل رقم عليه", async () => {
    const number = await create();
    const away = await create(mansour);
    await b.owner.query("update shipments set reference = 'inv 7', pieces = 2 where number = $1", [
      number,
    ]);
    const ready = await packing.must<OwnParcel[]>("GET", `ready-parcels?storeId=${karrada}`);
    expect(ready.find((one) => one.number === number)).toMatchObject({
      ...{ recipientName: "رنا جبار", pieces: 2, codes: [number, "INV7"] },
    });
    expect(ready.map((one) => one.number)).not.toContain(away);
    expect(ready).toHaveLength((await placeOf(packing, karrada))?.ready ?? 0);
    const status = async (by: Device, storeId: number) =>
      (await by.call("GET", `ready-parcels?storeId=${storeId}`)).statusCode;
    expect(await status(packing, mansour)).toBe(404);
    expect(await status(entry, karrada)).toBe(403);
  });

  test("لا تصير بعهدتنا قبل أن يؤكد التاجر، وما لم يُمسح يبقى عنده باسمه", async () => {
    const [first, second, left] = [await create(), await create(), await create()];
    await ask(packing);
    const id = await counted(first, second);
    expect(await statusOf(first)).toBe("new");

    const confirm = only((await work(packing)).confirms);
    expect(confirm).toMatchObject({ id, kind: "pickup", count: 2 });
    const seen = await packing.must<OwnHandover>("GET", `handovers/${id}`);
    expect(seen.left.map(({ number }) => number)).toEqual([left]);
    expect((await answer(packing, id, 2)).json()).toMatchObject({ status: "done", byApp: true });

    expect(await b.get(first)).toMatchObject({ status: "picked_up", holderType: "courier" });
    expect(await statusOf(left)).toBe("new");
    // انتهى الطلب، والباقية تنتظر طلباً جديداً
    expect(await placeOf(packing, karrada)).toMatchObject({ ready: 1, pickup: null });
  });

  test("العدد مختلف: يعيد المندوب العد ثم يرسله من جديد", async () => {
    const [first, second] = [await create(), await create()];
    const id = await counted(first);
    expect((await take(id, second)).json().code).toBe("waits_for_merchant");
    expect((await answer(packing, id, 1, { agrees: false })).json().status).toBe("counting");
    expect((await answer(packing, id, 1)).json().code).toBe("counting_again");
    await take(id, second);
    await step(id, "send");
    // الشاشة القديمة فيها العدد القديم
    expect((await answer(packing, id, 1)).json().code).toBe("count_changed");
    expect((await answer(packing, id, 2)).statusCode).toBe(200);
  });

  test("شحنة متجر آخر أو ممسوحة قبل قليل تُرفض، والممسوحة بالخطأ تخرج", async () => {
    const [mine, other] = [await create(), await create(mansour)];
    const id = await count();
    expect((await take(id, other)).json().code).toBe("other_store");
    expect((await take(id, mine)).statusCode).toBe(200);
    expect((await take(id, mine)).json().code).toBe("already_scanned");
    expect((await step(id, "items/remove", { code: mine })).json<Handover>().items).toEqual([]);
    expect((await step(id, "send")).json().code).toBe("nothing_scanned");
  });

  test("ألغاها التاجر بعد المسح: تخرج من الكشف ولا تصير بعهدة المندوب", async () => {
    const [stays, gone] = [await create(), await create()];
    const id = await counted(stays, gone);
    await owner.must("POST", `shipments/${gone}/cancel`);
    expect((await answer(packing, id, 1)).statusCode).toBe(200);
    expect(await statusOf(gone)).toBe("cancelled");
    expect(await statusOf(stays)).toBe("picked_up");
  });

  test("أكده اثنان معاً: يُحسب الأول، ويعرف الثاني من أكده", async () => {
    const id = await counted(await create());
    const answers = await Promise.all([answer(packing, id, 1), answer(owner, id, 1)]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const second = answers.find(({ statusCode }) => statusCode === 409);
    expect(second?.json().message).toContain("أكده");
  });

  test("تاجر بلا تطبيق: يُكتب اسم من عدّ، ويراه صاحب الحساب مكتوباً بلا تأكيد من فريقه", async () => {
    const number = await create();
    const id = await count();
    await take(id, number);
    expect((await step(id, "without-app", { receiverName: "أبو ليث" })).statusCode).toBe(200);
    expect(await statusOf(number)).toBe("picked_up");
    const { items } = await owner.must<OwnHandoverList>("GET", "handovers");
    expect(only(items)).toMatchObject({ confirmedByName: "أبو ليث", byApp: false });
  });

  test("العد لمن بدأه: مندوب آخر لا يكمله، ولا يُستلم من شاشة الشحنة", async () => {
    const number = await create();
    const id = await count();
    expect((await take(id, number, courier2)).statusCode).toBe(404);
    const again = { merchantId: b.shop, storeId: karrada };
    expect((await b.call(courier2, "POST", "/api/handovers", again)).statusCode).toBe(409);
    expect((await b.act(courier, number, "pick_up")).statusCode).toBe(422);
  });

  test("تاجر لم يطلب مندوباً: أول ملصق يفتح كشف مكانه، وما استلمه يبقى باسمه حتى المخزن", async () => {
    const number = await create();
    const other = await create(mansour);
    const start = (code: string) => b.call(courier, "POST", "/api/handovers/by-label", { code });
    const { id } = (await start(number)).json<{ id: number }>();
    expect((await errands()).counts).toMatchObject([{ id, kind: "pickup", count: 1 }]);
    expect((await take(id, other)).json().code).toBe("other_store");
    // مُسحت، فلا تفتح كشفاً ثانياً
    expect((await start(number)).json().code).toBe("already_scanned");
    await step(id, "send");
    await step(id, "without-app", { receiverName: "أبو ليث" });
    expect(await errands()).toMatchObject({ counts: [], taken: 1 });
    // ليست جديدة الآن، فلا يبقى بعدها كشف فارغ
    expect((await start(number)).statusCode).toBe(409);
    expect((await errands()).counts).toEqual([]);
  });

  test("مندوب فرع آخر لا يعدّ عند تاجرنا، ولا يأخذ طلبه ممن أُسند إليه", async () => {
    await create();
    await ask(packing);
    const place = { merchantId: b.shop, storeId: karrada };
    expect((await b.call(b.cookies.courier, "POST", "/api/handovers", place)).statusCode).toBe(404);
    expect((await placeOf(packing, karrada))?.pickup).toMatchObject({ isOnWay: false });
    const nobody = { merchantId: 99_999, storeId: null };
    expect((await b.call(courier, "POST", "/api/handovers", nobody)).statusCode).toBe(404);
  });

  test("من يعدّ النقد لا يرى في الكشف القديم مبلغ ما سُلّم ولم يُعدّ، ولا في ملفه", async () => {
    const number = await create();
    const id = await counted(number);
    expect((await answer(packing, id, 1)).statusCode).toBe(200);
    await b.owner.query(
      `with s as (update shipments set status = 'delivered', cod_amount = 45000 where number = $1
         returning id, merchant_id, cod_amount)
       insert into merchant_dues (merchant_id, shipment_id, branch_id, kind, amount)
       select merchant_id, id, $2, 'delivery', cod_amount from s`,
      [number, b.najaf.id],
    );
    const seen = await b.must<Handover>(supervisor, "GET", `/api/handovers/${id}`);
    expect(only(seen.items)).toMatchObject({ number, codAmount: null });
    const own = await packing.must<OwnHandover>("GET", `handovers/${id}`);
    expect(only(own.items).codAmount).toBe(45_000);
  });

  test("السند المطبوع فيه مكان التوقيعين، عندنا وعند التاجر", async () => {
    const id = await counted(await create());
    const labels = async ({ statusCode, rawPayload }: Awaited<ReturnType<typeof b.call>>) => {
      expect(statusCode).toBe(200);
      return (await readXlsx(rawPayload)).flatMap(({ data }) => data.map(([label]) => label));
    };
    const signed = ["توقيع التاجر", "توقيع من سلّم أو استلم"];
    const query = `format=xlsx&id=${id}`;
    const ours = await b.call(supervisor, "GET", `/api/exports/handover?${query}`);
    expect(await labels(ours)).toEqual(expect.arrayContaining(signed));
    const own = await owner.call("GET", `../exports/my-handover?${query}`);
    expect(await labels(own)).toEqual(expect.arrayContaining(signed));
  });

  test("لا يُنقل مندوب وعنده كشف مفتوح", async () => {
    await counted(await create());
    const moved = await b.call(b.cookies.admin, "PATCH", `/api/users/${courierId}`, {
      placement: {
        role: "courier",
        scope: "branch",
        branchId: b.basra.id,
        regionId: null,
        stationId: null,
      },
    });
    expect(moved.json().code).toBe("count_open");
  });
});

describe("تسليم الراجع", () => {
  test("لكل متجر كشفه، والراجع يخرج من قائمة المخزن حتى يؤكده تاجره", async () => {
    const [first, second] = [await returning(), await returning(mansour)];
    const files = await sendBack(first, second);
    expect(files.map(({ storeName }) => storeName).sort()).toEqual(["الكرادة", "المنصور"]);
    const storeWork = await b.must<{ kind: string }[]>(
      b.cookies.najafStore,
      "GET",
      `/api/store-work?branchId=${b.najaf.id}`,
    );
    expect(storeWork.map(({ kind }) => kind)).not.toContain("to_merchant");
    // موظف الكرادة يؤكد راجع متجره وحده
    expect(only((await work(packing)).confirms).storeName).toBe("الكرادة");
  });

  test("السليمة تصير عنده، والتالفة تفتح قضيتها، والتي لم يستلمها تبقى بعهدتنا", async () => {
    const [good, broken, missing] = [await returning(), await returning(), await returning()];
    const { id } = only(await sendBack(good, broken, missing));
    const flaws = [
      { number: broken, flaw: "damaged", note: "الزجاج مكسور" },
      { number: missing, flaw: "not_received", note: null },
    ];
    expect((await answer(packing, id, 3, { agrees: false })).json().code).toBe("mark_missing");
    expect((await answer(packing, id, 3, { flaws })).statusCode).toBe(200);
    expect(await statusOf(good)).toBe("returned");
    expect(await statusOf(broken)).toBe("returned");
    expect(await statusOf(missing)).toBe("at_warehouse");
    const { items } = await b.must<{ items: Case[] }>(
      b.cookies.admin,
      "GET",
      "/api/cases?open=true",
    );
    expect(items.map(({ kind, number }) => [kind, number]).sort()).toEqual(
      [broken, missing].map((number) => ["return_damaged", number]).sort(),
    );
    // وتعود التي لم تصله إلى ما ينتظر التسليم
    expect(only(await sendBack(missing)).count).toBe(1);
  });

  test("مع مندوب: لا يُقفل يومه وهو يحملها، ويعيدها المخزن إلى الرف إذا لم تُسلّم", async () => {
    const number = await returning();
    const { najafStore } = b.cookies;
    const { id } = only(await sendBack(number));
    await b.must(najafStore, "PUT", `/api/handovers/${id}/courier`, { courierId });
    const mine = await errands();
    expect(only(mine.counts)).toMatchObject({ id, kind: "return" });

    const note = { note: "المتجر مغلق" };
    expect((await step(id, "call-off", note)).statusCode).toBe(403);
    expect((await step(id, "call-off", note, najafStore)).statusCode).toBe(200);
    expect(only(await sendBack(number)).id).not.toBe(id);
  });

  test("«لم أستلمها» تفتح قضية على المندوب الذي كانت معه", async () => {
    const number = await returning();
    const { id } = only(await sendBack(number));
    await b.must(b.cookies.najafStore, "PUT", `/api/handovers/${id}/courier`, { courierId });
    const flaws = [{ number, flaw: "not_received", note: "لم تصل" }];
    expect((await answer(packing, id, 1, { flaws })).statusCode).toBe(200);
    expect(await heldBy(number)).toBe(courierId);
  });

  test("من حمل الراجع لا يؤكده وحده، والمشرف يؤكده، ولصاحبه 48 ساعة ليعترض", async () => {
    const [good, missing] = [await returning(), await returning()];
    const { id } = only(await sendBack(good, missing));
    await b.must(b.cookies.najafStore, "PUT", `/api/handovers/${id}/courier`, { courierId });
    const receiver = { receiverName: "أبو ليث" };
    expect((await step(id, "without-app", receiver)).statusCode).toBe(403);
    expect(await statusOf(good)).toBe("at_warehouse");
    expect((await step(id, "without-app", receiver, supervisor)).statusCode).toBe(200);
    expect(only((await work(packing)).toCheck)).toMatchObject({ id, byApp: false });

    const said = { number: missing, flaw: "not_received", note: null };
    const object = (body: object) => packing.call("POST", `handovers/${id}/objections`, body);
    expect((await object(said)).statusCode).toBe(200);
    expect((await object(said)).statusCode).toBe(404);
    expect(await heldBy(missing)).toBe(courierId);

    await b.owner.query("update handovers set ended_at = ended_at - interval '49 hours'");
    expect((await object({ ...said, number: good })).json().code).toBe("objection_closed");
    expect((await work(packing)).toCheck).toEqual([]);
  });

  test("ما أكده التاجر من تطبيقه لا يُعترض عليه بعده", async () => {
    const number = await returning();
    const { id } = only(await sendBack(number));
    expect((await answer(packing, id, 1)).statusCode).toBe(200);
    const said = { number, flaw: "damaged", note: null };
    const late = await packing.call("POST", `handovers/${id}/objections`, said);
    expect(late.json().code).toBe("objection_closed");
  });

  test("المندوب لا يُخرج من كشفه شحنة في كشف غيره", async () => {
    const back = await returning();
    const { id } = only(await sendBack(back));
    await create();
    const mine = await count();
    expect((await step(mine, "items/remove", { code: back })).json().code).toBe("not_in_handover");
    expect((await answer(packing, id, 1)).statusCode).toBe(200);
  });

  test("مسحة راجع في لحظة إنهاء كشفه تدخل كشفاً جديداً، بلا خطأ", async () => {
    const [first, second] = [await returning(), await returning()];
    const { najafStore } = b.cookies;
    const session = await b.openSession(najafStore, "to_merchant", { merchantId: b.shop }, b.najaf);
    await b.scan(najafStore, session, first);
    // يُنهي الكشف غيرنا وهو مقفل، والمسحة تنتظره
    const other = new Client({ connectionString: OWNER_URL });
    await other.connect();
    await other.query("begin");
    await other.query("update handovers set status = 'confirming', sent_at = now()");
    const scanning = b.scan(najafStore, session, second);
    await new Promise((done) => setTimeout(done, 200));
    await other.query("commit");
    await other.end();
    expect((await scanning).scan).toMatchObject({ ok: true });
  });

  test("أُعيد إرسالها قبل أن يستلمها تاجرها: تخرج من الكشف", async () => {
    const [stays, resent] = [await returning(), await returning()];
    const { id } = only(await sendBack(stays, resent));
    await b.mustAct(b.cookies.admin, resent, "resend", { note: "الزبون يريدها" });
    expect((await answer(packing, id, 2)).json().code).toBe("count_changed");
    expect((await answer(packing, id, 1)).statusCode).toBe(200);
    expect(await statusOf(resent)).toBe("at_warehouse");
  });
});

test("التاجر متعدد الفروع لا يجيز طلب الاستلام من متجر خارج نطاق الموظف", async () => {
  const { id } = await b.must<{ id: number }>(
    b.cookies.admin,
    "POST",
    `/api/merchants/${b.shop}/stores`,
    { name: "فرع ثان", branchId: b.mosul.id, address: "شارع الجامعة" },
  );
  const { times } = await b.must<{ times: { day: string; part: string }[] }>(
    b.cookies.najafStore,
    "GET",
    `/api/pickups/options?branchId=${b.najaf.id}`,
  );
  const request = (storeId: number) =>
    b.call(b.cookies.najafStore, "POST", "/api/pickups", {
      merchantId: b.shop,
      storeId,
      requestId: randomUUID(),
      note: null,
      ...times[0],
    });
  expect((await request(id)).json().fields).toHaveProperty("storeId");
  expect((await b.owner.query("select id from pickups where store_id=$1", [id])).rowCount).toBe(0);
  expect((await request(karrada)).statusCode).toBe(201);
});
