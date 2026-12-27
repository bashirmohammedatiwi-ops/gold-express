/** حالات بطاقة الزبون كما في جدولها في وثيقة العمليات. والدرجة في customer-score.test.ts */
import { randomUUID } from "node:crypto";
import type { AuditEntry, CustomerAddress, CustomerLookup } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { actorOf, createWorld, type Person, type World } from "../../../test/world.ts";
import { cleanUp } from "../../cleanup.ts";
import { customerLookups } from "../../db/schema/index.ts";

let w: World;
let admin: string;
let najafPerson: Person;
let najaf: string;
let basra: string;
let courier: string;
let najafArea: number;
let shop: number;
let otherShop: number;
let basraShop: number;
let nextPhone = 0;

const ok = async (cookie: string, method: string, url: string, body?: object) => {
  const res = await w.call(cookie, method, url, body);
  if (res.statusCode >= 300) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body}`);
  return res.json();
};
const newPhone = () => `0790${String(1_000_000 + nextPhone++)}`;

/** شحنة من الطريق الذي تسلكه الشاشات. يعيد رقمها */
async function ship(phone: string, fields: object = {}, cookie = admin): Promise<string> {
  const { number } = await ok(cookie, "POST", "/api/shipments", {
    requestId: randomUUID(),
    merchantId: shop,
    storeId: null,
    reference: "",
    recipientName: "علي",
    recipientPhone: phone,
    recipientPhone2: null,
    governorate: "najaf",
    areaId: najafArea,
    address: "قرب المدرسة",
    codAmount: 20_000,
    declaredValue: null,
    pieces: 1,
    description: "",
    notes: "",
    allowOpen: false,
    ...fields,
  });
  return number;
}
/** نتيجة الشحنة مباشرة، بلا المرور بكل محطاتها */
const settle = (number: string, status: string, daysAgo = 0) =>
  w.owner.query(
    `update shipments set status = $2, status_changed_at = now() - make_interval(days => $3),
       created_at = least(created_at, now() - make_interval(days => $3)) where number = $1`,
    [number, status, daysAgo],
  );
const tomorrow = () => new Date(Date.now() + 27 * 3_600_000).toISOString().slice(0, 10);
const delivered = async (phone: string, fields: object = {}, daysAgo = 0) =>
  settle(await ship(phone, fields), "delivered", daysAgo);

const look = (cookie: string, phone: string, merchantId = shop): Promise<CustomerLookup> =>
  ok(cookie, "POST", "/api/customer-lookups", { merchantId, phone });
const acceptRaw = (cookie: string, id: string | null, phone: string, merchantId = shop) =>
  w.call(cookie, "POST", `/api/customer-lookups/${id}/acceptance`, { merchantId, phone });
async function addressesOf(phone: string, merchantId = shop, cookie = najaf) {
  const { id } = await look(cookie, phone, merchantId);
  const res = await acceptRaw(cookie, id, phone, merchantId);
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json() as CustomerAddress[];
}
const audited = async (action: string) =>
  (await ok(admin, "GET", "/api/audit")).items.filter(
    (entry: AuditEntry) => entry.action === action,
  );
const setting = (name: string, value: string) =>
  w.owner.query(`update customer_card_settings set ${name} = ${value}`);

beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  najafPerson = await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id });
  najaf = await w.signIn(najafPerson);
  basra = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }));
  courier = await w.signIn(await w.addPerson("courier", "branch", { branchId: w.najaf.id }));
  await ok(admin, "PUT", "/api/modules/customers/switch", {
    branchId: null,
    enabled: true,
    isReady: true,
  });
  najafArea = (
    await ok(admin, "POST", "/api/areas", {
      governorate: "najaf",
      name: "حي السعد",
      isCenter: true,
      branchId: w.najaf.id,
    })
  ).id;
  await ok(admin, "POST", "/api/prices", {
    priceListId: null,
    originBranchId: null,
    governorate: "najaf",
    isCenter: true,
    fee: 5000,
    effectiveFrom: new Date().toISOString(),
  });
  const merchant = async (name: string, phone: string, branchId: number) =>
    (
      await ok(admin, "POST", "/api/merchants", {
        name,
        phone,
        branchId,
        address: "",
        goodsType: "",
        allowOpen: false,
      })
    ).id;
  shop = await merchant("متجر ليان", "07801111111", w.najaf.id);
  otherShop = await merchant("دار الأناقة", "07802222222", w.najaf.id);
  basraShop = await merchant("بيت الهدايا", "07803333333", w.basra.id);
});
beforeEach(async () => {
  await w.owner.query("delete from customer_lookups");
  await w.owner.query("delete from customer_card_settings");
  // كما تعمل بعد أن تفتحها الإدارة على كل التجار
  await w.owner.query(
    "insert into customer_card_settings (shares_addresses, shares_scores) values (true, true)",
  );
});
afterAll(() => w.close());

describe("من يرى ماذا", () => {
  test("زبون التاجر نفسه: المنطقة قبل الموافقة، وبياناته كاملة بعدها", async () => {
    const phone = newPhone();
    await delivered(phone, { recipientPhone2: "07709998877" });
    const lookup = await look(najaf, phone);
    expect(lookup).toEqual({
      id: expect.any(String),
      outcome: "own",
      suggestion: { governorate: "najaf", areaName: "حي السعد", wasDelivered: true },
      score: { received: 1, refused: 0, unreached: 0, grade: null, level: "new" },
    });
    const accepted = await acceptRaw(najaf, lookup.id, phone);
    expect(accepted.json()).toEqual([
      {
        name: "علي",
        phone2: "07709998877",
        governorate: "najaf",
        areaId: najafArea,
        address: "قرب المدرسة",
        wasDelivered: true,
      },
    ]);
  });

  test("زبون مسجل عند تاجر آخر: العنوان فقط، بلا اسم ولا هاتف ثانٍ ولا رقم داخل النص", async () => {
    const phone = newPhone();
    await delivered(phone, {
      merchantId: otherShop,
      recipientPhone2: "07709998877",
      address: "قرب الجامع، اتصل ٠٧٧٠ ١٢٣ ٤٥٦٧ أو +964 770-999-8877",
    });
    expect((await look(najaf, phone)).outcome).toBe("shared");
    expect(await addressesOf(phone)).toEqual([
      {
        name: null,
        phone2: null,
        governorate: "najaf",
        areaId: najafArea,
        address: "قرب الجامع، اتصل أو",
        wasDelivered: true,
      },
    ]);
  });

  test("رقم غير مسجل، أو لم يُسلَّم إليه عند غيره: لا اقتراح", async () => {
    const phone = newPhone();
    expect(await look(najaf, phone)).toMatchObject({ outcome: "none", suggestion: null });
    const number = await ship(phone, { merchantId: otherShop });
    expect((await look(najaf, phone)).outcome).toBe("none");
    await settle(number, "delivered", 800);
    expect((await look(najaf, phone)).outcome).toBe("none");
  });

  test("الرقم نفسه بأي كتابة زبون واحد", async () => {
    const phone = newPhone();
    await delivered(phone);
    for (const written of [`+964 ${phone.slice(1)}`, `00964${phone.slice(1)}`, phone.slice(1)]) {
      expect((await look(najaf, written)).outcome).toBe("own");
    }
  });

  test("إعداد واحد يحصر البطاقة بشحنات التاجر نفسه", async () => {
    const phone = newPhone();
    await delivered(phone, { merchantId: otherShop });
    await setting("shares_addresses", "false");
    expect((await look(najaf, phone)).outcome).toBe("none");
  });

  test("الموظف يبحث لتجار نطاقه فقط، والمندوب لا يبحث، والقسم المطفأ لا يجيب", async () => {
    const body = { merchantId: basraShop, phone: newPhone() };
    const status = async (cookie: string, payload: object) =>
      (await w.call(cookie, "POST", "/api/customer-lookups", payload)).statusCode;
    expect(await status(najaf, body)).toBe(422);
    expect(await status(basra, body)).toBe(200);
    expect(await status(courier, { ...body, merchantId: shop })).toBe(403);
    const flip = (enabled: boolean) =>
      ok(admin, "PUT", "/api/modules/customers/switch", {
        branchId: null,
        enabled,
        isReady: enabled,
      });
    await flip(false);
    expect(await status(basra, body)).toBe(404);
    await flip(true);
  });
});

describe("أي عنوان يُقترح", () => {
  test("شحنة في الطريق: عنوانها مع علامة أنه لم يُسلَّم بعد. والملغاة لا تغيّر شيئاً", async () => {
    const phone = newPhone();
    const number = await ship(phone);
    expect((await look(najaf, phone)).suggestion?.wasDelivered).toBe(false);
    await settle(number, "cancelled");
    expect((await look(najaf, phone)).outcome).toBe("none");
  });

  test("عنوان فشل بسببه التوصيل: يُقترح آخر عنوان ناجح غيره، ولو أُجلت الشحنة بعدها", async () => {
    const phone = newPhone();
    await delivered(phone, { address: "بيت قديم" }, 20);
    await delivered(phone, { address: "بيت جديد" }, 10);
    const failed = await ship(phone, { address: "بيت جديد", recipientName: "أبو علي" });
    for (const [operation, over] of [
      ["warehouse_in"],
      ["go_out"],
      ["fail_attempt", { reason: "address_problem" }],
      ["postpone", { postponedTo: tomorrow() }],
    ] as const) {
      const who = operation === "warehouse_in" ? najaf : courier;
      const body = { requestId: randomUUID(), operation, ...over };
      await ok(who, "POST", `/api/shipments/${failed}/operations`, body);
    }
    expect((await addressesOf(phone)).map(({ address }) => address)).toEqual(["بيت قديم"]);
    // نجاح أحدث من الفشل يعيده
    await delivered(phone, { address: "بيت جديد" });
    expect((await addressesOf(phone))[0]?.address).toBe("بيت جديد");
  });

  test("أب وابن على رقم واحد: قائمة باسم كل منهما وعنوانه، وأقصاها خمسة", async () => {
    const phone = newPhone();
    await delivered(phone, { recipientName: "الأب", address: "بيت الأب" }, 3);
    await delivered(phone, { recipientName: "الابن", address: "بيت الابن" }, 1);
    const pairs = (await addressesOf(phone)).map(({ name, address }) => [name, address]);
    expect(pairs).toEqual([
      ["الابن", "بيت الابن"],
      ["الأب", "بيت الأب"],
    ]);
    for (let i = 0; i < 5; i++) await delivered(phone, { address: `بيت رقم ${i}` });
    expect(await addressesOf(phone)).toHaveLength(5);
  });

  test("عنوان صُحح على الشحنة يُقترح مصححاً", async () => {
    const phone = newPhone();
    const number = await ship(phone);
    await ok(najaf, "PATCH", `/api/shipments/${number}`, { address: "قرب المستشفى" });
    await settle(number, "delivered");
    expect((await addressesOf(phone)).map(({ address }) => address)).toEqual(["قرب المستشفى"]);
  });

  test("منطقة أُغلقت: يمتلئ الباقي، وتُختار المنطقة", async () => {
    const phone = newPhone();
    await delivered(phone);
    await w.owner.query("update areas set is_active = false where id = $1", [najafArea]);
    const [address] = await addressesOf(phone);
    await w.owner.query("update areas set is_active = true where id = $1", [najafArea]);
    expect(address).toMatchObject({ governorate: "najaf", areaId: null });
  });
});

describe("الموافقة مربوطة ببحثها", () => {
  test("مرة واحدة، للمستخدم والتاجر والرقم أنفسهم، خلال 10 دقائق. والمرفوض يُسجَّل", async () => {
    const phone = newPhone();
    await delivered(phone);
    const { id } = await look(najaf, phone);
    const refused = async (...args: Parameters<typeof acceptRaw>) =>
      expect((await acceptRaw(...args)).statusCode).toBe(409);
    await refused(najaf, randomUUID(), phone);
    await refused(admin, id, phone);
    await refused(najaf, id, newPhone());
    await refused(najaf, id, phone, otherShop);
    expect((await acceptRaw(najaf, id, phone)).statusCode).toBe(200);
    await refused(najaf, id, phone);

    const late = await look(najaf, phone);
    await w.owner.query("update customer_lookups set at = now() - interval '11 minutes'");
    await refused(najaf, late.id, phone);

    const items = await audited("customer.address_refused");
    expect(items).toHaveLength(6);
    expect(JSON.stringify(items)).not.toContain(phone);
  });

  test("السجل يحفظ الرقم مغطى مع بصمته، والموظف لا يرى بحث غيره ولا يمحو بحثه", async () => {
    const phone = newPhone();
    await look(admin, phone);
    await look(najaf, phone);
    const { rows } = await w.owner.query("select * from customer_lookups");
    expect(JSON.stringify(rows)).not.toContain(phone);
    expect(new Set(rows.map((row) => row.phone_fingerprint)).size).toBe(1);

    const actor = actorOf("branch_manager", najafPerson.id, { branchId: w.najaf.id });
    const seen = await w.db.asActor(actor, (tx) => tx.select().from(customerLookups));
    expect(seen.map((row) => row.actorId)).toEqual([najafPerson.id]);
    const removed = await w.db.asActor(actor, (tx) =>
      tx.delete(customerLookups).returning({ id: customerLookups.id }),
    );
    expect(removed).toEqual([]);
  });

  test("سجل البحث يُحذف بعد 90 يوماً", async () => {
    await look(najaf, newPhone());
    await cleanUp(w.db);
    const count = async () => (await w.owner.query("select from customer_lookups")).rowCount;
    expect(await count()).toBe(1);
    await w.owner.query("update customer_lookups set at = now() - interval '91 days'");
    await cleanUp(w.db);
    expect(await count()).toBe(0);
  });
});

describe("حدود البحث", () => {
  test("الرقم الغريب بعد حد التاجر بلا بطاقة، وزبائنه يستمرون، والإدارة تُنبَّه مرة", async () => {
    await setting("merchant_searches_per_day", "4");
    await setting("unused_searches_alert", "3");
    const mine = newPhone();
    await delivered(mine);
    for (let i = 0; i < 4; i++) expect((await look(najaf, newPhone())).outcome).toBe("none");
    expect(await look(najaf, newPhone())).toEqual({
      id: null,
      outcome: "limited",
      suggestion: null,
      score: null,
    });
    expect((await look(najaf, mine)).outcome).toBe("own");
    // الحد على التاجر، فموظف آخر لا يفتحه
    expect((await look(admin, newPhone())).outcome).toBe("limited");
    expect(await audited("customer.many_unused_lookups")).toHaveLength(1);
  });

  test("التاجر الكبير حده ثلاثة أضعاف ما نستلمه منه يومياً", async () => {
    await setting("merchant_searches_per_day", "1");
    // 14 شحنة مستلمة في 14 يوماً: معدل واحد في اليوم، فحده 3
    for (let i = 0; i < 14; i++) await delivered(newPhone(), { merchantId: basraShop });
    const outcomes = [];
    for (let i = 0; i < 4; i++) outcomes.push((await look(basra, newPhone(), basraShop)).outcome);
    expect(outcomes).toEqual(["none", "none", "none", "limited"]);
  });

  test("حد الموظف في الدقيقة لا يتجاوزه طلبان معاً", async () => {
    await setting("user_searches_per_minute", "3");
    const found = await Promise.all(Array.from({ length: 8 }, () => look(najaf, newPhone())));
    expect(found.filter(({ outcome }) => outcome === "limited")).toHaveLength(5);
  });
});

describe("حد يوقف جمع عناوين زبائن الآخرين", () => {
  /** زبون عند تاجر آخر، بحث عنه الموظف ووافق */
  async function reveal(merchantId = shop, cookie = najaf): Promise<string> {
    const phone = newPhone();
    await delivered(phone, { merchantId: merchantId === shop ? otherShop : shop });
    await addressesOf(phone, merchantId, cookie);
    return phone;
  }
  const outcomeForStranger = async (merchantId = shop) => {
    const phone = newPhone();
    await delivered(phone, { merchantId: merchantId === shop ? otherShop : shop });
    return (await look(najaf, phone, merchantId)).outcome;
  };

  test("بلا شحنة أو أُلغيت شحنتها: يتوقف الاقتراح بقية اليوم، وزبائن التاجر يستمرون", async () => {
    await setting("unsaved_per_day", "2");
    const mine = newPhone();
    await delivered(mine);
    const first = await ship(await reveal(), {}, najaf);
    await ship(await reveal(), {}, najaf);
    expect(await outcomeForStranger()).toBe("shared");
    await settle(first, "cancelled");
    await reveal();
    expect(await outcomeForStranger()).toBe("paused");
    expect((await look(najaf, mine)).outcome).toBe("own");
    // الموظف نفسه مع تاجر آخر: الحد يتبعه
    expect(await outcomeForStranger(otherShop)).toBe("paused");
  });

  test("بحوث كثيرة قبل الحد لا تفتح عناوين بعده", async () => {
    await setting("unsaved_per_day", "1");
    const waiting: [string | null, string][] = [];
    for (let i = 0; i < 2; i++) {
      const phone = newPhone();
      await delivered(phone, { merchantId: otherShop });
      waiting.push([(await look(najaf, phone)).id, phone]);
    }
    const codes = [];
    for (const [id, phone] of waiting) codes.push((await acceptRaw(najaf, id, phone)).statusCode);
    expect(codes).toEqual([200, 429]);
  });

  test("شحنات محفوظة تنتظر الاستلام لها حدها، وتخرج منه عند الاستلام", async () => {
    await setting("awaiting_pickup", "1");
    await w.owner.query("update shipments set created_at = now() - interval '20 days'");
    const number = await ship(await reveal(), {}, najaf);
    expect(await outcomeForStranger()).toBe("paused");
    await settle(number, "picked_up");
    expect(await outcomeForStranger()).toBe("shared");
  });

  test("ما لم نستلمه بعد 3 أيام يبقى محسوباً 30 يوماً", async () => {
    await setting("never_picked_up", "1");
    await reveal();
    const age = (days: number) =>
      w.owner.query(
        `update customer_lookups set at = now() - make_interval(days => $1),
           accepted_at = now() - make_interval(days => $1)`,
        [days],
      );
    await age(4);
    expect(await outcomeForStranger()).toBe("paused");
    await age(31);
    expect(await outcomeForStranger()).toBe("shared");
  });
});
