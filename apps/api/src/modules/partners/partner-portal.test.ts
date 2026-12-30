/** الشريك من بوابته: من يرى تجاره، وماذا يرى من كل واحد، وكيف يضيف تاجراً */
import type {
  MemberMe,
  OwnDueList,
  OwnMerchant,
  OwnMerchantFile,
  OwnMerchantList,
  OwnShipment,
  OwnShipmentList,
  PartnerOverview,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { Device } from "../../../test/merchant-app.ts";

const SHOP = "07824000021";
/** له حساب عندنا قبل الشريك */
const KNOWN = "07803333344";
const PLACE = { province: "النجف", area: "المركز", address: "شارع السوق" };
let a: ApiWorld;
let partner: number;
let shop: number;
let known: number;

beforeAll(async () => {
  a = await createApiWorld();
  const { rows } = await a.b.owner.query(
    "select merchant_id as id from merchant_members where phone = '07801111111'",
  );
  partner = rows[0].id;
  const made = await a.b.must<{ id: number }>(a.b.cookies.admin, "POST", "/api/merchants", {
    ...{ name: "متجر له حساب", phone: KNOWN, branchId: a.b.najaf.id, address: null },
    ...{ goodsType: null, allowOpen: false },
  });
  known = made.id;
});
afterAll(() => a.b.close());

const setPartner = (isActive: boolean) =>
  a.b.must(a.b.cookies.admin, "PUT", `/api/merchants/${partner}/partner`, {
    ...{ pays: "merchant", requestsPerMinute: 600, isActive },
  });
const list = async (query = "", device: Device = a.owner): Promise<OwnMerchant[]> =>
  (await device.must<OwnMerchantList>("GET", `partner/merchants?${query}`)).items;
const isPartner = async (device: Device) =>
  (await device.must<MemberMe>("GET", "me")).current?.isPartner;
/** موظف عند الشريك، يدخل من هاتفه */
const hire = async (phone: string, work: object): Promise<Device> => {
  await a.owner.must("POST", "owner-code");
  await a.b.owner.query("delete from login_throttle where key like 'code:%'");
  await a.owner.must("POST", "team", {
    ...{ fullName: "موظف المنصة", phone, storeIds: [], onlyOwn: false, ...work },
    code: a.app.codeOf("07801111111"),
  });
  return a.app.join(phone);
};

test("من ليس شريكاً لا يرى الشاشة ولا يفتحها رابطها", async () => {
  expect(await isPartner(a.owner)).toBe(false);
  for (const path of ["partner", "partner/merchants", `partner/merchants/${known}`]) {
    expect((await a.owner.call("GET", path)).statusCode).toBeGreaterThanOrEqual(403);
  }
  const add = { name: "متجر", phone: SHOP, ...PLACE };
  expect((await a.owner.call("POST", "partner/merchants", add)).json().code).toBe("not_a_partner");
  await setPartner(true);
  expect(await isPartner(a.owner)).toBe(true);
});

describe("يضيف تاجراً من شاشته", () => {
  test("الجديد يعمل فوراً، ورقمه عند الشريك هاتفه إن لم يكتب غيره. والضغطة الثانية لا تكرره", async () => {
    const body = { name: "عطور المدينة", phone: SHOP, ...PLACE };
    const first = await a.owner.must<{ merchantId: number }>("POST", "partner/merchants", body);
    const again = await a.owner.must<{ merchantId: number }>("POST", "partner/merchants", body);
    expect(again).toEqual(first);
    shop = first.merchantId;
    expect(await list()).toMatchObject([
      { merchantId: shop, name: "عطور المدينة", reference: SHOP, running: 0, due: 0 },
    ]);
  });

  test("من له حساب عندنا ينتظر موافقته، ولا يُفتح شيء منه ولا يُعرف رقمه قبلها", async () => {
    const answer = await a.owner.must("POST", "partner/merchants", {
      ...{ name: "اسم كتبه الشريك", phone: KNOWN, reference: "K-7", ...PLACE },
    });
    expect(answer).toEqual({ merchantId: null });
    expect(await list()).toHaveLength(1);
    expect(await list("view=waiting")).toMatchObject([
      { merchantId: null, name: "اسم كتبه الشريك", running: null, due: null },
    ]);
    for (const path of ["", "/shipments", "/dues"]) {
      const res = await a.owner.call("GET", `partner/merchants/${known}${path}`);
      expect(res.statusCode).toBe(404);
    }
    expect(await a.owner.must<PartnerOverview>("GET", "partner")).toMatchObject({
      ...{ active: 1, waiting: 1, past: 0, commission: { terms: [], months: [] } },
    });
  });
});

describe("ما يراه من كل تاجر", () => {
  let number = "";
  beforeAll(async () => {
    const { rows } = await a.b.owner.query("select id from stores where merchant_id = $1", [shop]);
    number = await a.b.stored({ merchantId: shop, storeId: rows[0].id });
    await a.b.goOut(a.b.people.courier, number);
    await a.b.mustAct(a.b.cookies.courier, number, "deliver");
    await a.b.stored({ merchantId: shop, storeId: rows[0].id });
  });

  test("طلباته وأرقامه وماله، بلا من يستلم ماله", async () => {
    expect(await list()).toMatchObject([{ running: 1, due: 45_000 }]);
    const file = await a.owner.must<OwnMerchantFile>("GET", `partner/merchants/${shop}`);
    expect(file).toMatchObject({
      ...{ counts: { running: 1 }, money: { waiting: 45_000, due: 45_000 } },
    });
    expect(file.money).not.toHaveProperty("destination");
    const orders = `partner/merchants/${shop}/shipments`;
    const { items } = await a.owner.must<OwnShipmentList>("GET", `${orders}?place=arrived`);
    expect(items.map((order) => order.number)).toEqual([number]);
    const order = await a.owner.must<OwnShipment>("GET", `${orders}/${number}`);
    expect(order).toMatchObject({ number, fee: 5000 });
    const dues = await a.owner.must<OwnDueList>("GET", `partner/merchants/${shop}/dues`);
    expect(dues.items).toMatchObject([{ number, amount: 45_000 }]);
    // وليس في قائمة طلباته هو
    expect((await a.owner.call("GET", `shipments/${number}`)).statusCode).toBe(404);
  });

  test("يجده برقم طلبه، وبهاتفه، وببعض اسمه. وطلب تاجر ليس معه لا يجد أحداً", async () => {
    for (const q of [number, SHOP, "المدينة"]) {
      expect(await list(`q=${encodeURIComponent(q)}`)).toMatchObject([{ merchantId: shop }]);
    }
    const other = await a.b.stored({ merchantId: known, storeId: null });
    expect(await list(`q=${other}`)).toEqual([]);
    expect(await list("q=%25")).toEqual([]);
  });

  test("ملفه كما في الشاشة، وفيه كلام التاجر", async () => {
    const files = [
      ["partner-shops?format=xlsx", "عطور المدينة"],
      [`partner-shop-shipments?format=xlsx&id=${shop}&place=arrived`, number],
      [`partner-shop-money?format=xlsx&id=${shop}`, number],
      ["my-commission?format=xlsx", "الشهر"],
    ];
    for (const [path, has] of files) {
      const res = await a.owner.call("GET", `../exports/${path}`);
      expect(res.statusCode, res.body).toBe(200);
      expect((await readXlsx(res.rawPayload))[0]?.data.flat()).toContain(has);
    }
    const stranger = await a.owner.call(
      "GET",
      `../exports/partner-shop-money?format=xlsx&id=${known}`,
    );
    expect(stranger.statusCode).toBe(404);
  });

  test("فريق الشريك: لكل عمل ما يراه، ومن لا يرى حسابه كله لا يرى التجار", async () => {
    const at = `partner/merchants/${shop}`;
    const clerk = await hire("07824000031", { job: "store_manager", powers: ["money.use"] });
    expect(await isPartner(clerk)).toBe(true);
    expect(await list("", clerk)).toMatchObject([{ running: 1, due: 45_000 }]);
    // لا يرى الأجرة عند الشريك، فلا يراها عند تاجره
    const order = await clerk.must<OwnShipment>("GET", `${at}/shipments/${number}`);
    expect(order).toMatchObject({ fee: null, net: null });
    const add = { name: "متجر", phone: "07824000099", ...PLACE };
    expect((await clerk.call("POST", "partner/merchants", add)).statusCode).toBe(403);

    const books = await hire("07824000032", { job: "accountant", powers: ["money.use"] });
    expect(await list("", books)).toMatchObject([{ running: null, due: 45_000 }]);
    expect((await books.must<OwnMerchantFile>("GET", at)).counts).toBeNull();
    expect((await books.call("GET", `${at}/shipments`)).statusCode).toBe(403);
    expect((await books.must<OwnDueList>("GET", `${at}/dues`)).items).toHaveLength(1);

    const viewer = await hire("07824000033", { job: "viewer" });
    expect(await isPartner(viewer)).toBe(false);
    expect((await viewer.call("GET", "partner/merchants")).json().code).toBe("not_a_partner");
    expect((await viewer.call("GET", `${at}/shipments`)).statusCode).toBe(404);
  });
});

test("خرج التاجر فلا يُفتح شيء منه، وتوقف الشريك فلا يفتح أحداً", async () => {
  const at = `partner/merchants/${shop}`;
  const his = await a.app.join(SHOP);
  const { keys } = await his.must<{ keys: { id: number }[] }>("GET", "keys");
  await his.must("POST", `keys/${keys[0]?.id}/stop`);
  expect(await list()).toEqual([]);
  expect(await list("view=past")).toMatchObject([{ merchantId: null, status: "ended", due: null }]);
  expect((await a.owner.call("GET", `${at}/shipments`)).statusCode).toBe(404);
  await setPartner(false);
  expect(await isPartner(a.owner)).toBe(false);
  expect((await a.owner.call("GET", "partner/merchants")).statusCode).toBe(403);
});
