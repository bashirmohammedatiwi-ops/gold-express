/** ما ترجعه الشركة إلينا: تقول إنها أعادته دفعة واحدة، ويبقى بعهدتها حتى نمسحه بأيدينا */
import { randomUUID } from "node:crypto";
import type {
  CarrierParcel,
  CarrierWaiting,
  CarrierWork,
  PortalHome,
  PortalParcelFile,
  PortalSentBack,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, handTo, startCarrier } from "../../../test/carrier.ts";
import { type CarrierDevice, createCarrierPortal } from "../../../test/carrier-portal.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";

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

const say = (number: string, saying: string, over: object = {}) =>
  ours.boss.must("POST", `parcels/${number}/say`, { requestId: randomUUID(), saying, ...over });
async function held(over: object = {}): Promise<string> {
  const number = await b.stored(over);
  await handTo(b, ours.id, number);
  await ours.boss.must("POST", "parcels/receive", { numbers: [number] });
  return number;
}
async function returning(): Promise<string> {
  const number = await held();
  await say(number, "returning");
  return number;
}
const sendBack = (numbers: string[], who = ours.boss) =>
  who.must<PortalSentBack>("POST", "parcels/send-back", { numbers });
const placeOf = async (number: string) =>
  (await ours.boss.must<PortalParcelFile>("GET", `parcels/${number}`)).place;
const work = (branchId = b.basra.id, cookies = b.cookies.store) =>
  b.must<CarrierWork>(cookies, "GET", `/api/carriers/${ours.id}/work?branchId=${branchId}`);
const scan = (code: string, branchId = b.basra.id, cookies = b.cookies.store) =>
  b.call(cookies, "POST", `/api/carriers/${ours.id}/returns`, { branchId, code });
const heldBy = async (number: string) =>
  (await b.owner.query("select holder_type from shipments where number = $1", [number])).rows[0]
    .holder_type;
const saidTimes = async (number: string) =>
  (
    await b.owner.query(
      `select count(*)::int as n from carrier_updates u join carrier_parcels p on p.id = u.parcel_id
       join shipments s on s.id = p.shipment_id where s.number = $1 and u.code = 'returned'`,
      [number],
    )
  ).rows[0].n;

test("تقول إنها أعادت شحنتين: تنتظران مسحنا، ولا تخرج واحدة من عهدتها قبله", async () => {
  const [one, two] = [await returning(), await returning()];
  expect(await sendBack([one, two])).toEqual({ sentBack: 2, refused: [] });
  expect(await placeOf(one)).toBe("on_way_back");
  expect(await heldBy(one)).toBe("carrier");

  // عندنا: من ينتظر المسح ومتى قالت، في شاشة المخزن وعدد الرئيسية وقائمة المتابعة
  const { sentBack, sentBackCount } = await work();
  expect(sentBack.map(({ number }) => number)).toEqual([one, two]);
  expect(sentBackCount).toBe(2);
  const { items } = await b.must<{ items: CarrierWaiting[] }>(
    ...([b.cookies.store, "GET", `/api/carrier-work?branchId=${b.basra.id}`] as const),
  );
  expect(items.find(({ id }) => id === ours.id)).toMatchObject({ sentBack: 2 });
  const followed = await b.must<{ items: CarrierParcel[] }>(
    ...([b.cookies.admin, "GET", `/api/carriers/${ours.id}/parcels?filter=sent_back`] as const),
  );
  expect(followed.items.map(({ number }) => number).toSorted()).toEqual([one, two].toSorted());

  // نمسح واحدة: تخرج من عهدتها ومن القائمتين، وتبقى الثانية
  expect((await scan(one)).statusCode).toBe(200);
  expect(await placeOf(one)).toBe("ended");
  expect(await heldBy(one)).toBe("branch");
  expect((await work()).sentBack.map(({ number }) => number)).toEqual([two]);
  expect((await ours.boss.must<PortalHome>("GET", "home")).counts.on_way_back).toBe(1);

  // متأخرة: وصلت مخزننا وانتهت. ومسحها عندنا ثانية لا يُقبل
  expect(await sendBack([one])).toEqual({
    sentBack: 0,
    refused: [{ number: one, message: "وصلت مخزننا من قبل وانتهت عندكم" }],
  });
  expect((await scan(one)).statusCode).toBe(409);
});

test("الضغط مرتين، وموظفان معاً: خبر واحد، ولا يُرفض أحد", async () => {
  const number = await returning();
  const both = await Promise.all([sendBack([number, number]), sendBack([number])]);
  expect(both).toEqual([
    { sentBack: 1, refused: [] },
    { sentBack: 1, refused: [] },
  ]);
  expect(await sendBack([number])).toEqual({ sentBack: 1, refused: [] });
  expect(await saidTimes(number)).toBe(1);
  const { rows } = await b.owner.query(
    "select after from audit_log where action = 'carrier.parcels_sent_back' order by id desc",
  );
  expect(rows[0].after).toEqual({ count: 1 });
});

test("ما لا يرجع الآن يُرفض بسببه، ولا يوقف ما معه", async () => {
  const good = await returning();
  const delivering = await held();
  const delivered = await held();
  await say(delivered, "delivered");
  const waiting = await b.stored();
  await handTo(b, ours.id, waiting);
  const another = await b.stored();
  await giveTo(b, theirs.id, another);
  const { sentBack, refused } = await sendBack([delivering, delivered, waiting, another, good]);
  expect(sentBack).toBe(1);
  expect(Object.fromEntries(refused.map(({ number, message }) => [number, message]))).toEqual({
    [delivering]: "ما زالت للتوصيل. افتحوها وسجّلوا أنها لن تُسلَّم، ثم أعيدوها",
    [delivered]: "انتهت عندكم: سُلّمت",
    [waiting]: "أكّدوا استلامها أولاً",
    [another]: "ليست من شحناتكم عندنا",
  });
  expect(await placeOf(delivering)).toBe("with_you");
  // وشركة أخرى لا تعيد شحنة هذه
  const mine = await returning();
  expect(await sendBack([mine], theirs.boss)).toMatchObject({ sentBack: 0, refused: [{}] });
  expect(await placeOf(mine)).toBe("to_return");
});

test("فرع آخر لا يرى ما ينتظر هذا الفرع، ولا يمسحه عنه", async () => {
  const number = await returning();
  await sendBack([number]);
  const { najafStore } = b.cookies;
  expect((await work(b.najaf.id, najafStore)).sentBack).toEqual([]);
  const denied = await scan(number, b.basra.id, najafStore);
  expect(denied.statusCode).toBeGreaterThanOrEqual(400);
  expect((await scan(number, b.najaf.id, najafStore)).statusCode).toBeGreaterThanOrEqual(400);
  expect(await heldBy(number)).toBe("carrier");
});

test("قسم رجع من شحنة أخذ الزبون بعضها: يُعاد برقم ملصقها", async () => {
  const number = await held({ pieces: 2 });
  await say(number, "partial", { amount: 30_000 });
  const owner = await app.join("07801111111");
  await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
  const support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
  const amounts = `/api/shipments/${number}/amounts`;
  await b.must(support, "POST", amounts, {
    ...{ requestId: randomUUID(), amount: 30_000, note: null },
    back: { kind: "partial", pieces: 1, what: "قميص" },
  });
  const { items } = await b.must<{ items: { id: number }[] }>(support, "GET", amounts);
  await owner.must("POST", `amounts/${items[0]?.id}/answer`, { answer: "approve" });
  await say(number, "partial", { amount: 30_000 });

  expect(await sendBack([number])).toEqual({ sentBack: 1, refused: [] });
  expect(await placeOf(`${number}-R1`)).toBe("on_way_back");
  expect(await sendBack([number])).toEqual({ sentBack: 1, refused: [] });
  expect((await scan(`${number}-R1`)).statusCode).toBe(200);
  // الأصل سُلّم، ولم يبق منه شيء
  expect((await sendBack([number])).refused).toEqual([{ number, message: "انتهت عندكم: سُلّمت" }]);
});

test("شركة أخبارها من موظفنا لا تسجل من هنا", async () => {
  const id = await startCarrier(b, "manual");
  await portal.invite(id, "07821110003");
  const boss = await portal.enter("07821110003");
  const refused = await boss.call("POST", "parcels/send-back", { numbers: ["1000000000"] });
  expect(refused.statusCode).toBe(403);
});
