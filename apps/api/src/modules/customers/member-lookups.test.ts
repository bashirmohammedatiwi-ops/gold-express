/** البحث عن زبون من تطبيق التاجر. الحالة المرقمة من الحالات الخمس عشرة المتفق عليها لموظفي التاجر */
import { randomUUID } from "node:crypto";
import type {
  AuditEntry,
  CustomerAddress,
  CustomerLookup,
  MemberMe,
  OwnShipment,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { customerLookups } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";

const OWNER = "07801111111";
const OTHER_OWNER = "07802222222";
let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let karrada: number;
let mansour: number;
let entry: Device;
let mate: Device;
let mateId: number;
let next = 0;
const newPhone = () => `0783${String(1_000_000 + next++)}`;

const openStore = async (merchantId: number, name: string) =>
  (
    await w.must<{ id: number }>(w.cookies.admin, "POST", `/api/merchants/${merchantId}/stores`, {
      ...{ name, branchId: w.najaf.id, address: null },
    })
  ).id;
async function hire(owner: Device, ownerPhone: string, over: object = {}) {
  const phone = newPhone();
  await owner.must("POST", "owner-code");
  await w.owner.query("delete from login_throttle where key like 'code:%'");
  const { id } = await owner.must<{ id: number }>("POST", "team", {
    ...{ fullName: `موظف ${next}`, phone, job: "order_entry", storeIds: [karrada], onlyOwn: false },
    ...{ code: app.codeOf(ownerPhone), ...over },
  });
  return { id, phone };
}

const look = (by: Device, phone: string) =>
  by.must<CustomerLookup>("POST", "customer-lookups", { phone });
const outcome = async (by: Device, phone = newPhone()) => (await look(by, phone)).outcome;
const accept = (by: Device, id: string | null, phone: string) =>
  by.call("POST", `customer-lookups/${id}/acceptance`, { phone });
async function addressesOf(by: Device, phone: string): Promise<CustomerAddress[]> {
  const { id } = await look(by, phone);
  return (await accept(by, id, phone)).json();
}
const delivered = async (recipientPhone: string, over: object = {}) => {
  const number = await w.create({ recipientPhone, recipientPhone2: "07709998877", ...over });
  await w.owner.query("update shipments set status = 'delivered' where number = $1", [number]);
};
const setting = (name: string, value: number) =>
  w.owner.query(`update customer_card_settings set ${name} = $1`, [value]);
const flip = (enabled: boolean) =>
  w.must(w.cookies.admin, "PUT", "/api/modules/customers/switch", {
    branchId: null,
    enabled,
    isReady: enabled,
  });

beforeAll(async () => {
  w = await createBranchWork();
  app = createMerchantApp(w);
  karrada = await openStore(w.shop, "الكرادة");
  mansour = await openStore(w.shop, "المنصور");
  const owner = await app.join(OWNER);
  entry = await app.join((await hire(owner, OWNER)).phone);
  const second = await hire(owner, OWNER);
  mate = await app.join(second.phone);
  mateId = second.id;
  await flip(true);
});
beforeEach(async () => {
  await w.owner.query("delete from customer_lookups");
  await w.owner.query("delete from customer_card_settings");
  // كما تعمل بعد أن تفتحها الإدارة على كل التجار
  await w.owner.query(
    "insert into customer_card_settings (shares_addresses, shares_scores) values (true, true)",
  );
});
afterAll(async () => {
  vi.restoreAllMocks();
  await w.close();
});

describe("من يرى ماذا", () => {
  test("زبون في متجر مسموح له: المنطقة أولاً، ثم اسمه وبياناته بعد الموافقة", async () => {
    const phone = newPhone();
    await delivered(phone, { storeId: karrada });
    const lookup = await look(entry, phone);
    expect(lookup).toMatchObject({
      outcome: "own",
      suggestion: { governorate: "basra", areaName: "العشار", wasDelivered: true },
      score: { received: 1, level: "new" },
    });
    const accepted = await accept(entry, lookup.id, phone);
    expect(accepted.json()).toMatchObject([
      { name: "أم حسين", phone2: "07709998877", address: "قرب الجسر" },
    ]);
  });

  test("زبون في متجر ليس من متاجره، أو عند تاجر آخر: العنوان وحده", async () => {
    for (const where of [{ storeId: mansour }, { merchantId: w.shop2 }]) {
      const phone = newPhone();
      await delivered(phone, where);
      expect(await outcome(entry, phone)).toBe("shared");
      expect(await addressesOf(entry, phone)).toMatchObject([
        { name: null, phone2: null, address: "قرب الجسر" },
      ]);
    }
  });

  test("بحث زميله ليس له، لا للموافقة ولا للقراءة", async () => {
    const phone = newPhone();
    await delivered(phone, { storeId: karrada });
    const { id } = await look(entry, phone);
    expect((await accept(mate, id, phone)).statusCode).toBe(409);
    const asMate = { id: mateId, merchantId: w.shop } as Member;
    const seen = await w.db.asMember(asMate, (tx) => tx.select().from(customerLookups));
    expect(seen).toEqual([]);
  });

  test("من لا ينشئ شحنات لا يبحث، والقسم المطفأ لا يجيب", async () => {
    const owner = await app.join(OWNER);
    const packer = await app.join((await hire(owner, OWNER, { job: "packing" })).phone);
    const ask = async (by: Device) =>
      (await by.call("POST", "customer-lookups", { phone: newPhone() })).statusCode;
    expect(await ask(packer)).toBe(403);
    await flip(false);
    expect(await ask(entry)).toBe(404);
    await flip(true);
    expect(await ask(entry)).toBe(200);
  });
});

describe("الحدود", () => {
  test("الحالة 10: موظفان بحثا عن 30 رقماً جديداً لكل منهما، فيتوقف البحث عند 50 للتاجر كله", async () => {
    const mine = newPhone();
    await delivered(mine, { storeId: karrada });
    const outcomes: string[] = [];
    for (let i = 0; i < 30; i++) outcomes.push(await outcome(entry));
    // حد الدقيقة على الشخص، والحالة عن حد اليوم على التاجر
    for (let i = 0; i < 30; i++) outcomes.push(await outcome(mate));
    expect(outcomes.filter((one) => one === "none")).toHaveLength(50);
    expect(outcomes.slice(50).every((one) => one === "limited")).toBe(true);
    expect(await outcome(mate, mine)).toBe("own");
  });

  test("الشخص نفسه عند تاجرين له حد واحد", async () => {
    const owner = await app.join(OWNER);
    const otherOwner = await app.join(OTHER_OWNER);
    const { phone } = await hire(owner, OWNER);
    const person = await app.join(phone);
    const itsStore = await openStore(w.shop2, "الجادرية");
    const { id: secondJob } = await hire(otherOwner, OTHER_OWNER, { phone, storeIds: [itsStore] });
    await person.must("POST", "invites/accept", { memberId: secondJob });

    await setting("user_searches_per_minute", 2);
    const { places } = await person.must<MemberMe>("GET", "me");
    expect(places).toHaveLength(2);
    const outcomes: string[] = [];
    for (const { memberId } of [...places, ...places]) {
      await person.must("POST", "place", { memberId });
      outcomes.push(await outcome(person));
    }
    expect(outcomes).toEqual(["none", "none", "limited", "limited"]);
  });

  test("البحث الذي تبعته شحنة لا يُحسب بلا فائدة، وتنبيه الكثرة للإدارة لا لصاحب التاجر", async () => {
    await setting("unused_searches_alert", 2);
    const bought = newPhone();
    await look(entry, bought);
    await entry.must<OwnShipment>("POST", "shipments", {
      ...{ requestId: randomUUID(), storeId: karrada, reference: null, recipientName: "مريم حسن" },
      ...{ recipientPhone: bought, recipientPhone2: null, governorate: "basra" },
      ...{ areaId: w.areas.ashar, address: "قرب جامع الرشيد", codAmount: 45_000 },
      ...{ declaredValue: null, pieces: 1, description: null, notes: null, allowOpen: false },
    });
    const alerts = async () =>
      (await w.must<{ items: AuditEntry[] }>(w.cookies.admin, "GET", "/api/audit")).items.filter(
        ({ action }) => action === "customer.many_unused_lookups",
      ).length;
    // الحالات قبلها نبهت أيضاً، والسجل لا يُمحى
    const before = await alerts();
    await look(entry, newPhone());
    expect(await alerts()).toBe(before);
    await look(entry, newPhone());
    expect(await alerts()).toBe(before + 1);
    const owner = await app.join(OWNER);
    expect(JSON.stringify(await owner.must("GET", "team-log"))).not.toContain("unused");
  });
});
