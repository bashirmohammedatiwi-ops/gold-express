import { randomUUID } from "node:crypto";
import type {
  CustomerAddress,
  CustomerLookup,
  CustomerPrivacy,
  MerchantCard,
  RecentCustomer,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { actorOf, type Person } from "../../../test/world.ts";
import { NO_REQUEST } from "../../lib/audit.ts";
import { ourAsker } from "../customers/asker.ts";
import { CustomerCardService } from "../customers/customer-card.service.ts";
import { PhoneMarks } from "../customers/phone-marks.ts";

let w: BranchWork;
let owner: Device;
let admin: string;
let support: string;
let otherShop: number;
let manager: Person;
let next = 0;
const newPhone = () => `0786${String(1_000_000 + next++)}`;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  owner = await createMerchantApp(w).join("07801111111");
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  manager = await w.addPerson("hq_admin", "company");
  const { rows } = await w.owner.query("select id from merchants where phone = '07802222222'");
  otherShop = rows[0].id;
});
beforeEach(async () => {
  await w.owner.query("delete from customer_lookups");
  await w.owner.query("delete from merchant_cards");
  await w.owner.query(
    `update customer_card_settings set shares_addresses = true, shares_scores = true,
       unsaved_per_day = 10`,
  );
  await turn(true);
});
afterAll(() => w.close());

const turn = (enabled: boolean) =>
  w.must(admin, "PUT", "/api/modules/customers/switch", {
    branchId: null,
    enabled,
    isReady: enabled,
  });
const delivered = async (recipientPhone: string, over: object = {}) => {
  const number = await w.create({ recipientPhone, ...over });
  await w.owner.query("update shipments set status = 'delivered' where number = $1", [number]);
  return number;
};
const look = (phone: string, merchantId = otherShop) =>
  w.must<CustomerLookup>(admin, "POST", "/api/customer-lookups", { merchantId, phone });
const accept = (id: string | null, phone: string, merchantId = otherShop) =>
  w.call(admin, "POST", `/api/customer-lookups/${id}/acceptance`, { merchantId, phone });
const ticketAbout = async (number: string, asker = "customer") =>
  (
    await w.must<{ id: number }>(admin, "POST", "/api/tickets", {
      requestId: randomUUID(),
      asker,
      topic: "where_is",
      priority: null,
      number,
      merchantId: null,
      name: null,
      phone: null,
      aboutId: null,
      text: "لا أريد أن يظهر عنواني لأحد",
    })
  ).id;
const ask = (ticket: number, request: string, cookie = admin) =>
  w.call(cookie, "POST", `/api/tickets/${ticket}/customer-card`, {
    request,
    note: "اتصل من رقمه وأكد اسمه",
  });
const change = (action: string, cookie = admin, merchant = otherShop) =>
  w.call(cookie, "POST", `/api/merchants/${merchant}/customer-card`, {
    action,
    note: "راجعنا سجل بحثه",
  });
const cardOf = (merchant = otherShop) =>
  w.must<MerchantCard>(admin, "GET", `/api/merchants/${merchant}/customer-card`);

describe("طلب الزبون من تذكرته", () => {
  test("يُخفى عنوانه عن تاجر جديد عليه، ويبقى عند من تعامل معه، ومعه تقييمه", async () => {
    const phone = newPhone();
    const ticket = await ticketAbout(await delivered(phone));
    const before = await look(phone);
    expect(before.outcome).toBe("shared");
    expect((await ask(ticket, "hide_address")).json()).toMatchObject({ hidesAddress: true });

    // بحثٌ سبق الإخفاء لا يعيد العنوان بعده
    expect((await accept(before.id, phone)).json()).toEqual([]);
    const after = await look(phone);
    expect(after).toMatchObject({ outcome: "none", suggestion: null, score: { received: 1 } });
    expect((await look(phone, w.shop)).outcome).toBe("own");

    await ask(ticket, "show_address");
    expect((await look(phone)).outcome).toBe("shared");
  });

  test("يُحفظ طلبه والبطاقة مطفأة، ولا يضيع إذا تبدل مفتاح السيرفر", async () => {
    const phone = newPhone();
    const ticket = await ticketAbout(await delivered(phone));
    await turn(false);
    expect((await ask(ticket, "hide_address")).statusCode).toBe(200);
    await turn(true);
    const [first] = w.config.SECRETS_KEYS;
    const [current, previous] = [Buffer.alloc(32, 7), first];
    const card = new CustomerCardService(w.db, new PhoneMarks([current, previous]));
    const asker = ourAsker(actorOf("hq_admin", manager.id, { scope: "company" }));
    const found = await card.look(asker, { merchantId: otherShop, phone }, NO_REQUEST);
    expect(found).toMatchObject({ outcome: "none", score: { received: 1 } });
  });

  test("شحنة تُستبعد من تقييمه وتعود، وتقييمه يبدأ من اليوم", async () => {
    const phone = newPhone();
    const ticket = await ticketAbout(await delivered(phone));
    await delivered(phone);
    const received = async () => (await look(phone)).score?.received;
    expect(await received()).toBe(2);
    await ask(ticket, "exclude_result");
    expect(await received()).toBe(1);
    // ضغطة ثانية تجد المطلوب حاصلاً، ولا تكتب شيئاً
    const notes = () => w.owner.query("select 1 from ticket_events where ticket_id = $1", [ticket]);
    const before = (await notes()).rowCount;
    expect((await ask(ticket, "exclude_result")).statusCode).toBe(200);
    expect((await notes()).rowCount).toBe(before);
    expect(await received()).toBe(1);
    await ask(ticket, "include_result");
    expect(await received()).toBe(2);
    await ask(ticket, "restart_score");
    expect(await received()).toBe(0);
    // شحنة بعدها تُحسب
    await w.owner.query(
      "update shipments set status_changed_at = now() where recipient_phone = $1",
      [phone],
    );
    expect(await received()).toBe(2);
  });

  test("موظف الدعم يخفي العنوان ولا يغيّر التقييم، والتاجر لا يطلب عن زبونه", async () => {
    const number = await delivered(newPhone());
    const ticket = await ticketAbout(number);
    const { requests } = await w.must<CustomerPrivacy>(
      support,
      "GET",
      `/api/tickets/${ticket}/customer-card`,
    );
    expect(requests).toEqual(["hide_address"]);
    expect((await ask(ticket, "restart_score", support)).statusCode).toBe(403);
    expect((await ask(ticket, "hide_address", support)).statusCode).toBe(200);
    expect((await ask(await ticketAbout(number, "merchant"), "hide_address")).statusCode).toBe(404);
    expect((await ask(ticket, "hide_address", w.cookies.mosulManager)).statusCode).toBe(404);
  });
});

describe("البطاقة عند تاجر", () => {
  test("تتوقف عنه وحده، ولا يفيده بحث سبق الإيقاف", async () => {
    const phone = newPhone();
    await delivered(phone);
    const { id } = await look(phone);
    await change("stop");
    expect((await accept(id, phone)).statusCode).toBe(409);
    expect(await look(phone)).toMatchObject({ id: null, outcome: "limited", score: null });
    expect((await look(phone, w.shop)).outcome).toBe("own");
    await change("restart");
    expect((await look(phone)).outcome).toBe("shared");
  });

  test("وصل حد العناوين، فتعيد الإدارة فتحها بسبب، ويبدأ عدّه من جديد", async () => {
    await w.owner.query("update customer_card_settings set unsaved_per_day = 1");
    const [first, second] = [newPhone(), newPhone()];
    await delivered(first);
    await delivered(second);
    await accept((await look(first)).id, first);
    expect((await look(second)).outcome).toBe("paused");
    expect(await cardOf()).toMatchObject({ isPaused: true, revealed: 1 });
    await change("reopen");
    expect(await cardOf()).toMatchObject({ isPaused: false });
    const again = await look(second);
    expect(again.outcome).toBe("shared");
    await accept(again.id, second);
    expect(await cardOf()).toMatchObject({ isPaused: true });
  });

  test("القرار للإدارة وحدها، وبسبب مكتوب", async () => {
    expect((await change("stop", w.cookies.manager, w.shop)).statusCode).toBe(403);
    const bare = await w.call(admin, "POST", `/api/merchants/${otherShop}/customer-card`, {
      action: "stop",
      note: "",
    });
    expect(bare.statusCode).toBe(422);
  });
});

describe("سجل زبائن التاجر", () => {
  const recent = () => owner.must<RecentCustomer[]>("GET", "customers");

  test("آخر زبائنه في هاتفه بأحدث عنوان، بلا زبائن غيره", async () => {
    const [hers, others] = [newPhone(), newPhone()];
    await w.create({ recipientPhone: hers, address: "البيت القديم" });
    await delivered(hers, { address: "البيت الجديد" });
    await w.create({ recipientPhone: others, merchantId: otherShop });
    const list = await recent();
    expect(list.filter(({ phone }) => phone === hers)).toMatchObject([
      { address: "البيت الجديد", wasDelivered: true },
    ]);
    expect(list.map(({ phone }) => phone)).not.toContain(others);
  });

  test("يحذف زبوناً: لا يُقترح له ولو سُلّمت له شحنة، ويعود مع أول شحنة جديدة", async () => {
    const phone = newPhone();
    const number = await delivered(phone);
    const itsCustomer = () => owner.must<RecentCustomer[]>("GET", `customers?number=${number}`);
    expect((await itsCustomer()).map((one) => one.phone)).toEqual([phone]);
    await owner.must("POST", "customer-removals", { phone });
    expect(await itsCustomer()).toEqual([]);
    const lookup = () => owner.must<CustomerLookup>("POST", "customer-lookups", { phone });
    expect(await lookup()).toMatchObject({ outcome: "none", suggestion: null });
    expect((await recent()).map((one) => one.phone)).not.toContain(phone);
    expect((await owner.call("GET", `shipments/${number}`)).statusCode).toBe(200);
    // تاجر آخر لا يتأثر
    expect((await look(phone)).outcome).toBe("shared");

    await w.create({ recipientPhone: phone, address: "عنوان جديد" });
    const { id, outcome } = await lookup();
    expect(outcome).toBe("own");
    const found = (
      await owner.call("POST", `customer-lookups/${id}/acceptance`, { phone })
    ).json() as CustomerAddress[];
    expect(found.map(({ address }) => address)).toEqual(["عنوان جديد"]);
  });
});

test("تبدأ مغلقة على زبائن التاجر، والإدارة تفتحها وتغيّر الحدود", async () => {
  await w.owner.query("delete from customer_card_settings");
  await w.owner.query("insert into customer_card_settings default values");
  const url = "/api/customer-card/settings";
  const settings = await w.must<object>(admin, "GET", url);
  expect(settings).toMatchObject({ sharesAddresses: false, sharesScores: false });
  const phone = newPhone();
  await delivered(phone);
  expect(await look(phone)).toMatchObject({ outcome: "none", score: { received: 0 } });
  // العنوان والدرجة قراران منفصلان
  await w.must(admin, "PUT", url, { ...settings, sharesScores: true });
  expect(await look(phone)).toMatchObject({ outcome: "none", score: { received: 1 } });
  const wrong = await w.call(admin, "PUT", url, { ...settings, unsavedPerDay: 0 });
  expect(wrong.json().fields).toHaveProperty("unsavedPerDay");
  expect((await w.call(w.cookies.manager, "GET", url)).statusCode).toBe(403);
});
