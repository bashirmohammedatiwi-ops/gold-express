/** شركة بلا نظام تعمل من بوابتها: ترى شحناتها وحدها، وتقول ما حدث، ويختفي الزبون حين تنتهي */
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  addDays,
  type CarrierFile,
  type CarrierUserPass,
  type DeliveryProof,
  isoDayOf,
  type PortalHome,
  type PortalParcel,
  type PortalParcelFile,
  type PortalReceived,
  type PortalSaid,
  portalParcelsQuery,
  type ReconcileReceived,
  type ReconcileRow,
  type ShipmentAmounts,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, handTo, startCarrier } from "../../../test/carrier.ts";
import { type CarrierDevice, createCarrierPortal } from "../../../test/carrier-portal.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";
import { ORIGIN } from "../../../test/world.ts";
import { parcelsOf } from "./portal-parcels.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let portal: ReturnType<typeof createCarrierPortal>;
let ours: { id: number; boss: CarrierDevice };
let theirs: { id: number; boss: CarrierDevice };
beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  portal = createCarrierPortal(b, app);
  ours = await portal.company("07821110001");
  theirs = await portal.company("07821110002");
});
afterAll(() => b.close());

const TODAY = isoDayOf(new Date());
const listOf = async (who: CarrierDevice, query = "view=all") =>
  (await who.must<{ items: PortalParcel[] }>("GET", `parcels?${query}`)).items;
const fileOf = (number: string, who = ours.boss) =>
  who.must<PortalParcelFile>("GET", `parcels/${number}`);
const receive = (...numbers: string[]) =>
  ours.boss.must<PortalReceived>("POST", "parcels/receive", { numbers });
const saying = (over: object = {}) => ({ requestId: randomUUID(), saying: "delivered", ...over });
const say = (number: string, over: object = {}, who = ours.boss) =>
  who.call("POST", `parcels/${number}/say`, saying(over));
const said = async (number: string, over: object = {}) =>
  ours.boss.must<PortalSaid>("POST", `parcels/${number}/say`, saying(over));
async function held(over: object = {}): Promise<string> {
  const number = await b.stored(over);
  await handTo(b, ours.id, number);
  await receive(number);
  return number;
}
const rowOf = async (number: string) =>
  (await b.owner.query("select * from shipments where number = $1", [number])).rows[0];

describe("شحناتها", () => {
  test("ما في القائمة لا يظهر. وحين تخرج تراها كاملة، وتؤكدها فتصير بعهدتها", async () => {
    const number = await b.stored({ recipientPhone2: "07709999999", notes: "الباب الأزرق" });
    const { store } = b.cookies;
    const { batchId } = await b.must<{ batchId: number }>(
      ...([store, "POST", `/api/carriers/${ours.id}/scan`] as const),
      { branchId: b.basra.id, code: number },
    );
    expect(await listOf(ours.boss)).toEqual([]);
    expect(await ours.boss.must("POST", "parcels/receive", { numbers: [number] })).toMatchObject({
      ...{ received: 0, refused: [{ number }] },
    });
    await b.must(store, "POST", `/api/carrier-batches/${batchId}/give`, { receiverName: "كرار" });

    expect(await listOf(ours.boss, "view=waiting")).toMatchObject([
      {
        ...{ number, place: "waiting", state: "open", cod: 50_000, areaName: "العشار" },
        customer: {
          ...{ name: "أم حسين", phone: "07701234567", phone2: "07709999999" },
          ...{ address: "قرب الجسر", notes: "الباب الأزرق" },
        },
      },
    ]);
    // قبل أن تؤكدها لا يُسجل عليها شيء
    expect((await fileOf(number)).can).toEqual({ receive: true, say: [], photo: false });
    expect((await say(number)).statusCode).toBe(409);

    expect(await receive(number, "9999999999")).toEqual({
      received: 1,
      refused: [{ number: "9999999999", message: "ليست في ما سلّمناكم" }],
    });
    expect((await rowOf(number)).holder_type).toBe("carrier");
    // أكدها زميله أو ضغط مرتين
    expect(await receive(number)).toEqual({ received: 1, refused: [] });
    expect(await fileOf(number)).toMatchObject({
      ...{ place: "with_you", said: { saying: "received" } },
      history: [{ saying: "received", byName: "مستخدم 001", problem: null }],
    });
  });

  test("سُلّمت: يدخل المال حسابها، ويختفي الزبون من الشاشة والملف والقاعدة", async () => {
    const number = await held({ notes: "اتصل قبل الوصول" });
    await said(number, { saying: "postponed", postponedTo: addDays(TODAY, 1), note: "عند أم علي" });
    expect((await fileOf(number)).history[0]?.note).toBe("عند أم علي");
    const { parcel, message } = await said(number, { amount: 50_000 });
    expect(message).toBeNull();
    expect(parcel).toMatchObject({ place: "ended", state: "delivered", customer: null });
    expect(parcel.history.map(({ note }) => note)).toEqual([null, null, null]);
    expect((await rowOf(number)).status).toBe("delivered");
    const [line] = (
      await b.owner.query("select * from carrier_lines where carrier_id = $1", [ours.id])
    ).rows;
    expect(line).toMatchObject({ kind: "delivery", cash: "50000", fee: "4000", amount: "46000" });

    const files = await ours.boss.download("portal-parcels?view=all&format=xlsx");
    expect(files.statusCode).toBe(200);
    // بحثه برقم الزبون لا يجدها بعد أن انتهت
    const { recipient_phone: phone } = await rowOf(number);
    expect(await listOf(ours.boss, `view=ended&search=${phone}`)).toEqual([]);
    const seen = await b.db.asCarrier({ carrierId: ours.id }, async (tx) => {
      const { rows } = await tx.execute<Record<string, unknown>>(
        sql`select * from carrier_portal_parcels where number = ${number}`,
      );
      return rows[0];
    });
    for (const hidden of ["recipient_name", "recipient_phone", "address", "notes"]) {
      expect(seen?.[hidden]).toBeNull();
    }
  });

  test("تعذر، ثم لن تُسلَّم فترجع: خطوة بعد خطوة، ولا يُعرض ما لا يمكن", async () => {
    const number = await held();
    const reasonless = await say(number, { saying: "failed" });
    expect(reasonless.statusCode).toBe(422);
    const { parcel } = await said(number, { saying: "failed", reason: "no_answer" });
    expect(parcel.said).toMatchObject({ saying: "failed", reason: "no_answer" });
    expect(parcel.can.say).toContain("out");
    expect((await rowOf(number)).failure_reason).toBe("no_answer");

    const going = await said(number, { saying: "returning" });
    expect(going.parcel).toMatchObject({ place: "to_return", can: { say: ["returned", "lost"] } });
    expect((await say(number)).statusCode).toBe(409);
    const back = await said(number, { saying: "returned" });
    expect(back.parcel).toMatchObject({ place: "on_way_back", customer: null, can: { say: [] } });
    // تمسحها أيدينا، فتنتهي عندها
    await b.must(b.cookies.store, "POST", `/api/carriers/${ours.id}/returns`, {
      ...{ branchId: b.basra.id, code: number },
    });
    expect(await fileOf(number)).toMatchObject({ place: "ended", state: "returned" });
  });

  test("الضغط مرتين خبر واحد، واثنان معاً: الأول يُسجل والثاني يعرف أنها تغيرت", async () => {
    const [twice, race] = [await held(), await held()];
    const same = saying({ saying: "failed", reason: "refused" });
    const send = () => ours.boss.call("POST", `parcels/${twice}/say`, same);
    const both = await Promise.all([send(), send()]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect((await fileOf(twice)).history).toHaveLength(2);

    const answers = await Promise.all([say(race), say(race, { saying: "returning" })]);
    expect(answers.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    const { rows } = await b.owner.query(
      "select count(*)::int as n from carrier_updates where status = 'refused' and carrier_id = $1",
      [ours.id],
    );
    expect(rows[0].n).toBe(0);
  });

  test("تقول خبرها ويغيّر موظفنا العنوان في اللحظة نفسها: لا يُطلب من أحد أن يعيد", async () => {
    await b.owner.query("update carriers set debt_ceiling = 100000000 where merchant_id = $1", [
      ours.id,
    ]);
    for (let round = 0; round < 24; round++) {
      const number = await held();
      const news = round % 2 ? { saying: "failed", reason: "no_answer" } : {};
      const [heard, change] = await Promise.all([
        say(number, news),
        // تغيير يبدأ في كل مرة من لحظة أخرى في كتابة الخبر
        sleep(round % 12).then(() =>
          b.call(b.cookies.admin, "POST", `/api/shipments/${number}/changes`, {
            ...{
              requestId: randomUUID(),
              asker: "customer",
              kind: "address",
              value: "مقابل السوق",
            },
            reason: null,
          }),
        ),
      ]);
      expect(heard.statusCode, heard.body).toBe(200);
      // بعد تسليمها لا يُغيَّر عنوانها، وهذا جواب لا تعطل
      expect(change.statusCode, change.body).toBeLessThan(500);
    }
  });

  test("أخذ الزبون قسماً بلا موافقة التاجر: تعرف أننا نسأله، ثم تُسجل", async () => {
    const number = await held({ pieces: 2 });
    expect((await say(number, { saying: "partial" })).statusCode).toBe(422);
    const { parcel, message } = await said(number, { saying: "partial", amount: 30_000 });
    expect(message).toMatch(/التاجر/);
    expect(parcel.place).toBe("with_you");
    expect(parcel.history[0]).toMatchObject({
      saying: "partial",
      amount: 30_000,
      problem: message,
    });

    const owner = await app.join("07801111111");
    await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
    const support = await b.signIn(
      await b.addPerson("support", "branch", { branchId: b.basra.id }),
    );
    const amounts = `/api/shipments/${number}/amounts`;
    await b.must(support, "POST", amounts, {
      ...{ requestId: randomUUID(), amount: 30_000, note: null },
      back: { kind: "partial", pieces: 1, what: "قميص" },
    });
    const { items } = await b.must<ShipmentAmounts>(support, "GET", amounts);
    await owner.must("POST", `amounts/${items[0]?.id}/answer`, { answer: "approve" });
    expect((await said(number, { saying: "partial", amount: 30_000 })).message).toBeNull();
    // ما رجع قطعة بلا زبون
    const part = await fileOf(`${number}-R1`);
    expect(part).toMatchObject({ isPart: true, place: "to_return", customer: null });
    expect((await said(`${number}-R1`, { saying: "returned" })).parcel.place).toBe("on_way_back");
  });

  test("قبضت غير المبلغ: يقف سطرها حتى نحسمه، ويظهر لها موقوفاً", async () => {
    const number = await held();
    await said(number, { amount: 45_000 });
    const { items } = await ours.boss.must<{ items: object[] }>("GET", "lines?filter=disputed");
    expect(items).toMatchObject([{ number, cash: 50_000, saidCash: 45_000, isDisputed: true }]);
  });
});

describe("صورة الإثبات", () => {
  test("يراها موظفنا في إثبات التسليم، وتكرارها صورة واحدة، ولا تُرسل بعد يوم", async () => {
    const number = await held();
    const bytes = await newPhoto();
    const first = await ours.boss.photo(number, bytes);
    expect(first.statusCode).toBe(200);
    await said(number);
    // انقطع الاتصال فأعادها بعد التسليم
    const again = await ours.boss.photo(number, bytes);
    expect((again.json() as PortalParcelFile).photos).toHaveLength(1);
    expect((await ours.boss.photo(number)).statusCode).toBe(200);

    const proof = await b.must<DeliveryProof>(
      ...([b.cookies.manager, "GET", `/api/shipments/${number}/proof`] as const),
    );
    expect(proof.photos).toHaveLength(2);
    const shown = await b.call(b.cookies.manager, "GET", `/api/photos/${proof.photos[0]?.id}`);
    expect(shown.statusCode).toBe(200);

    await b.owner.query(
      `update carrier_parcels set ended_at = now() - interval '25 hours'
       where shipment_id = (select id from shipments where number = $1)`,
      [number],
    );
    expect((await fileOf(number)).can.photo).toBe(false);
    expect((await ours.boss.photo(number)).statusCode).toBe(409);
  });
});

describe("شركة أخرى", () => {
  test("لا ترى شحنة ولا حساباً ولا مطابقة ولا مستخدماً لغيرها، لا من الواجهة ولا من القاعدة", async () => {
    const number = await held();
    await said(await held());
    const received = await sendStatement(ours.boss, [[number, "واصل", 50_000]]);
    const { items } = await ours.boss.must<{ items: ReconcileRow[] }>(
      ...(["GET", `reconciliations/${received.id}/rows?view=all`] as const),
    );
    const { boss } = theirs;
    expect(await listOf(boss)).toEqual([]);
    expect(await boss.must("GET", "home")).toMatchObject({
      ...{ counts: { waiting: 0, with_you: 0 }, account: { youOwe: 0, disputed: 0 }, asked: 0 },
    });
    for (const path of ["lines", "lines?filter=disputed", "settlements", "reconciliations"]) {
      expect(await boss.must("GET", path)).toMatchObject({ items: [] });
    }
    for (const path of [`parcels/${number}`, `reconciliations/${received.id}`]) {
      expect((await boss.call("GET", path)).statusCode).toBe(404);
    }
    expect((await say(number, {}, boss)).statusCode).toBe(404);
    expect((await boss.photo(number)).statusCode).toBe(404);
    expect(await boss.must("POST", "parcels/receive", { numbers: [number] })).toMatchObject({
      received: 0,
    });
    const answer = await boss.call("POST", `reconciliation-rows/${items[0]?.id}/answer`, {
      agrees: true,
    });
    expect(answer.statusCode).toBe(404);
    const file = await boss.download(`portal-reconciliation?id=${received.id}&format=xlsx`);
    expect(file.statusCode).toBe(404);
    const { items: users } = await ours.boss.must<{ items: { id: string }[] }>("GET", "users");
    expect((await boss.call("POST", `users/${users[0]?.id}/stop`)).statusCode).toBe(404);

    // والقاعدة نفسها، ولو نسي الكود شرطه
    const own = ["carrier_users", "carrier_lines", "carrier_updates", "carrier_prices"];
    const money = ["carrier_settlements", "carrier_reconciliations", "carrier_reconciliation_rows"];
    await b.db.asCarrier({ carrierId: theirs.id }, async (tx) => {
      const count = async (from: string) =>
        (await tx.execute<{ n: number }>(sql.raw(`select count(*)::int as n from ${from}`))).rows[0]
          ?.n;
      expect(await count("carrier_portal_parcels")).toBe(0);
      for (const table of [...own, ...money]) {
        expect(await count(`${table} where carrier_id <> ${theirs.id}`), table).toBe(0);
      }
      expect(await count("merchants")).toBe(1);
      const closed = ["shipments", "carrier_parcels", "carrier_batches", "carriers", "users"];
      const secret = ["photos", "ledger_lines", "merchant_dues", "audit_log", "carrier_sessions"];
      for (const table of [...closed, ...secret]) expect(await count(table), table).toBe(0);
    });
    // وبلا شركة لا شيء
    const nobody = await b.db.asCustomer("x", (tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from carrier_portal_parcels`),
    );
    expect(nobody.rows[0]?.n).toBe(0);
  });

  test("الصفحات متصلة لا يسقط بينها سطر، وما انتهى يُبحث برقمه كاملاً", async () => {
    const pages = async (view: "ended" | "all") => {
      const asked = portalParcelsQuery.parse({ view });
      const all: number[] = [];
      for (let cursor: number | undefined; ; ) {
        const page = await b.db.asCarrier({ carrierId: ours.id }, (tx) =>
          parcelsOf(tx, { carrierId: ours.id }, { ...asked, cursor }, 2),
        );
        all.push(...page.items.map(({ id }) => id));
        if (page.nextCursor === null) return all;
        cursor = page.nextCursor;
      }
    };
    for (const view of ["ended", "all"] as const) {
      const whole = (await listOf(ours.boss, `view=${view}`)).map(({ id }) => id);
      expect(whole.length).toBeGreaterThan(2);
      expect(await pages(view)).toEqual(whole);
    }
    const [ended] = await listOf(ours.boss, "view=ended");
    const open = await held();
    const found = async (search: string) =>
      (await listOf(ours.boss, `view=all&search=${search}`)).map(({ number }) => number);
    expect(await found(ended?.number ?? "")).toEqual([ended?.number]);
    expect(await found((ended?.number ?? "").slice(0, -1))).not.toContain(ended?.number);
    expect(await found(open.slice(1))).toContain(open);
  });

  test("شحنة رجعت منها ثم سلّمها مندوبنا: تبقى عندها راجعة، ولا تعرف ما بعدها", async () => {
    const number = await held();
    for (const saying of ["returning", "returned"]) await said(number, { saying });
    const { store } = b.cookies;
    await b.must(store, "POST", `/api/carriers/${ours.id}/returns`, {
      ...{ branchId: b.basra.id, code: number },
    });
    await b.owner.query(
      "update shipments set status = 'delivered', carrier_id = null where number = $1",
      [number],
    );
    expect(await fileOf(number)).toMatchObject({ state: "returned", customer: null });
  });
});

test("شركتان تعملان معاً لزبون واحد: كل واحدة ترى شحنتها وحدها، وما مر بالأولى لا يصل الثانية", async () => {
  const { store } = b.cookies;
  const same = { recipientPhone: "07705559911", codAmount: 61_000 };
  const first = await held(same);
  const second = await b.stored({ ...same, codAmount: 62_000 });
  await handTo(b, theirs.id, second);
  await theirs.boss.must("POST", "parcels/receive", { numbers: [second] });

  const sides = [
    { who: ours.boss, own: first, other: second },
    { who: theirs.boss, own: second, other: first },
  ];
  for (const { who, own, other } of sides) {
    // هاتف الزبون نفسه في الشحنتين، فالبحث به هو ما يكشف غيرها
    for (const search of ["07705559911", own, other, other.slice(1)]) {
      const found = (await listOf(who, `view=all&search=${search}`)).map(({ number }) => number);
      expect(found, search).not.toContain(other);
      if (search === own || search.startsWith("077")) expect(found).toEqual([own]);
    }
    const file = await who.download("portal-parcels?view=all&format=pdf");
    expect(file.statusCode).toBe(200);
    expect((await who.call("GET", `parcels/${other}`)).statusCode).toBe(404);
    expect((await say(other, { amount: 61_000 }, who)).statusCode).toBe(404);
    expect((await who.photo(other)).statusCode).toBe(404);
  }

  // سلّمت كل واحدة شحنتها: مالها في حسابها وحدها
  for (const { who, own } of sides) expect((await say(own, {}, who)).statusCode).toBe(200);
  for (const { who, own, other } of sides) {
    const { items } = await who.must<{ items: { number: string }[] }>("GET", "lines");
    const numbers = items.map(({ number }) => number);
    expect([numbers.includes(own), numbers.includes(other)]).toEqual([true, false]);
  }

  // عادت من الأولى: لا تُسلَّم إلى الثانية، فلا يصل إليها ما جرى عند غيرها
  const back = await held();
  await said(back, { saying: "failed", reason: "no_answer" });
  await b.must(store, "POST", `/api/carriers/${ours.id}/returns`, {
    ...{ branchId: b.basra.id, code: back },
  });
  const again = await b.call(store, "POST", `/api/carriers/${theirs.id}/scan`, {
    ...{ branchId: b.basra.id, code: back },
  });
  expect([again.statusCode, again.json().code]).toEqual([409, "passed_one"]);
  expect((await theirs.boss.call("GET", `parcels/${back}`)).statusCode).toBe(404);
});

const csv = (rows: (string | number)[][]) =>
  Buffer.from([["رقم الوصل", "الحالة", "المبلغ"], ...rows].map((row) => row.join(",")).join("\n"));
async function sendStatement(who: CarrierDevice, rows: (string | number)[][]) {
  const query = new URLSearchParams({
    ...{ from: addDays(TODAY, -6), to: TODAY, covers: "all" },
    ...{ name: "كشف.csv", requestId: randomUUID() },
  });
  const res = await who.upload(`reconciliations?${query}`, csv(rows));
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json() as ReconcileReceived;
}

describe("حسابها ومطابقته", () => {
  test("ترفع كشفها فترى الفرق بكلام لها، ونسألها فتجيب، وما وافقت عليه ينتهي", async () => {
    const [less, more] = [await held(), await held()];
    for (const number of [less, more]) await said(number, { amount: 50_000 });
    const { id } = await sendStatement(ours.boss, [
      [less, "واصل", 45_000],
      [more, "واصل", 55_000],
    ]);
    const rows = async (view = "different") =>
      (
        await ours.boss.must<{ items: ReconcileRow[] }>(
          ...(["GET", `reconciliations/${id}/rows?view=${view}`] as const),
        )
      ).items;
    const [first, second] = await rows();
    expect(first).toMatchObject({ number: less, reasons: ["other_amount"], canHold: false });

    const desk = await b.signIn(await b.addPerson("accountant", "company"));
    const listed = await b.must<{ items: object[] }>(
      ...([desk, "GET", `/api/carriers/${ours.id}/reconciliations`] as const),
    );
    expect(listed.items[0]).toMatchObject({ id, isTheirs: true, source: "file" });
    await b.must(desk, "POST", `/api/carrier-reconciliation-rows/${second?.id}/step`, {
      ...{ was: "open", step: "asked", note: "من أين زادت 5,000؟" },
    });
    expect((await ours.boss.must<PortalHome>("GET", "home")).asked).toBe(1);
    expect((await rows())[1]).toMatchObject({
      ...{ step: "asked", note: "من أين زادت 5,000؟", noteByName: null },
    });

    const answer = (row: ReconcileRow | undefined, body: object) =>
      ours.boss.call("POST", `reconciliation-rows/${row?.id}/answer`, body);
    expect((await answer(first, { agrees: true })).json()).toMatchObject({ step: "ours" });
    expect((await answer(second, { agrees: false, note: "أجرة ثانية" })).json()).toMatchObject({
      ...{ step: "answered", answer: "أجرة ثانية", answerByName: "مستخدم 001" },
    });
    // «لا» بلا سبب لا تفيد من يراجع
    expect((await answer(second, { agrees: false })).statusCode).toBe(422);
    const file = await b.must<CarrierFile>(desk, "GET", `/api/carriers/${ours.id}`);
    expect(file.reconciling).toMatchObject({ last: { id }, answered: 1 });
    // انتهى، فلا جواب بعده
    expect((await answer(first, { agrees: false, note: "رجعت عن كلامي" })).statusCode).toBe(409);
    expect(await rows("waiting")).toHaveLength(
      (await ours.boss.must<{ waiting: number }>("GET", `reconciliations/${id}`)).waiting,
    );
  });

  test("كشفنا للفترة وبنود حسابها ملفات، والموظف لا يرى الحساب ولا ينزّل", async () => {
    const period = `from=${addDays(TODAY, -6)}&to=${TODAY}`;
    for (const path of [`portal-statement?${period}`, "portal-lines?filter=open"]) {
      expect((await ours.boss.download(`${path}&format=xlsx`)).statusCode).toBe(200);
    }
    await ours.boss.must("POST", "users", {
      ...{ fullName: "سائق", phone: "07821119999", job: "worker" },
    });
    const worker = await portal.enter("07821119999");
    expect(await worker.must("GET", "home")).toMatchObject({ account: null, asked: 0 });
    for (const path of ["account", "lines", "settlements", "reconciliations", "users"]) {
      expect((await worker.call("GET", path)).statusCode, path).toBe(403);
    }
    expect((await worker.download("portal-parcels?format=xlsx")).statusCode).toBe(403);
    const number = await held();
    expect((await say(number, {}, worker)).statusCode).toBe(200);
    expect((await fileOf(number)).history[0]?.byName).toBe("سائق");
  });
});

describe("من يدخل", () => {
  test("كوكي كل باب لا يفتح غيره، وموقع غير موقعها لا يكتب", async () => {
    const token = ours.boss.cookies.dahab_carrier ?? "";
    const { app: server } = b;
    const get = (url: string, cookies: Record<string, string>) =>
      server.inject({ method: "GET", url, cookies });
    expect((await get("/api/carriers", { dahab_session: token })).statusCode).toBe(401);
    expect((await get("/api/merchant-app/me", { dahab_merchant: token })).statusCode).toBe(401);
    const { admin } = b.cookies;
    expect((await get("/api/carrier-app/me", { dahab_carrier: admin })).statusCode).toBe(401);
    const from = await server.inject({
      ...{ method: "POST", url: "/api/carrier-app/auth/logout", cookies: ours.boss.cookies },
      headers: { origin: ORIGIN },
    });
    expect(from.statusCode).toBe(403);
  });

  test("جهاز جديد يحتاج رمزاً، والمعروف لا. ورقم مجهول جوابه جواب المعروف", async () => {
    const phone = "07821110001";
    const other = portal.device();
    const login = { phone, password: portal.PASSWORD };
    expect(await other.must("POST", "auth/login", login)).toMatchObject({ needsCode: true });
    expect((await other.call("GET", "me")).statusCode).toBe(401);
    await other.must("POST", "auth/login", { ...login, code: portal.codeOf(phone) });
    expect(await other.must("GET", "me")).toMatchObject({ job: "manager", mayTell: true });
    await other.must("POST", "auth/logout");
    expect((await other.call("GET", "me")).statusCode).toBe(401);
    expect(await other.must("POST", "auth/login", login)).toMatchObject({ needsCode: false });

    const stranger = portal.device();
    expect((await stranger.call("POST", "auth/code", { phone: "07829998877" })).statusCode).toBe(
      200,
    );
    expect(() => portal.codeOf("07829998877")).toThrow();
    const wrong = await stranger.call("POST", "auth/login", { ...login, password: "nope" });
    const unknown = await stranger.call("POST", "auth/login", {
      ...{ phone: "07829998877", password: "nope" },
    });
    expect(unknown.json()).toEqual(wrong.json());
  });

  test("المدير يضيف ويوقف فوراً، ولا يوقف نفسه، والرقم لشركة واحدة", async () => {
    const phone = "07821113333";
    const add = (who: CarrierDevice, over: object = {}) =>
      who.call("POST", "users", { fullName: "زهراء", phone, job: "worker", ...over });
    expect((await add(ours.boss)).json()).toEqual({ temporaryPassword: null } as CarrierUserPass);
    expect((await add(theirs.boss)).statusCode).toBe(422);
    const { rows } = await b.owner.query("select phone from users limit 1");
    const staff = await add(ours.boss, { phone: rows[0].phone });
    expect(staff.json()).toMatchObject({
      fields: { phone: "لا يمكن إضافة هذا الرقم، تواصل معنا" },
    });

    const his = await portal.enter(phone);
    const { items } = await ours.boss.must<{
      items: { id: string; phone: string; state: string }[];
    }>(...(["GET", "users"] as const));
    const of = (wanted: string) => items.find((one) => one.phone === wanted)?.id;
    expect((await ours.boss.call("POST", `users/${of("07821110001")}/stop`)).statusCode).toBe(409);
    await ours.boss.must("POST", `users/${of(phone)}/stop`);
    expect((await his.call("GET", "me")).statusCode).toBe(401);
    const back = { phone, password: portal.PASSWORD };
    expect((await his.call("POST", "auth/login", back)).statusCode).toBe(401);
    // صار يعمل عند الأخرى، فلا تعيده الأولى
    expect((await add(theirs.boss)).statusCode).toBe(200);
    expect((await ours.boss.call("POST", `users/${of(phone)}/again`)).statusCode).toBe(422);
  });

  test("شركة نخبرها ولا تسجل: ترى فقط. وقسم الشركات إذا أُطفئ يقفل البوابة", async () => {
    const id = await startCarrier(b, "manual");
    await portal.invite(id, "07821114444");
    const boss = await portal.enter("07821114444");
    const number = await b.stored();
    await giveTo(b, id, number);
    expect(await boss.must("GET", "me")).toMatchObject({ mayTell: false });
    expect(await fileOf(number, boss)).toMatchObject({ can: { receive: false, say: [] } });
    expect((await say(number, {}, boss)).statusCode).toBe(403);
    expect((await boss.photo(number)).statusCode).toBe(403);

    const flip = (enabled: boolean) =>
      b.must(b.cookies.admin, "PUT", "/api/modules/carriers/switch", {
        ...{ enabled, branchId: null, isReady: true },
      });
    await flip(false);
    expect((await boss.call("GET", "me")).statusCode).toBe(401);
    await flip(true);
    expect((await boss.call("GET", "me")).statusCode).toBe(200);
  });

  test("من لا يدير الشركات لا يدعو إليها، ومن غاب طويلاً يتوقف وحده", async () => {
    const body = { fullName: "أي أحد", phone: "07821115555", job: "manager" };
    const path = `/api/carriers/${ours.id}/users`;
    const desk = await b.signIn(await b.addPerson("accountant", "company"));
    for (const cookie of [b.cookies.manager, b.cookies.store, desk]) {
      expect((await b.call(cookie, "POST", path, body)).statusCode).toBe(403);
    }
    await b.must(b.cookies.admin, "POST", path, body);
    await portal.enter(body.phone);
    await b.owner.query(
      "update carrier_users set last_seen_at = now() - interval '61 days' where phone = $1",
      [body.phone],
    );
    await b.app.background.runNow("idle_carrier_users");
    const file = () => b.must<CarrierFile>(b.cookies.manager, "GET", `/api/carriers/${ours.id}`);
    const { items } = await b.must<{ items: { phone: string; state: string }[] }>(
      ...([b.cookies.admin, "GET", path] as const),
    );
    expect(items.find(({ phone }) => phone === body.phone)?.state).toBe("stopped");
    // الموقوف لا يُعد بين من يدخل بوابتها
    const working = items.filter(({ state }) => state !== "stopped");
    expect((await file()).portalUsers).toBe(working.length);
    const { rows } = await b.owner.query(
      "select actor_name, after from audit_log where action = 'carrier.user_joined' order by id desc limit 1",
    );
    expect(rows[0].actor_name).toMatch(/^أي أحد، شركة/);
  });
});
