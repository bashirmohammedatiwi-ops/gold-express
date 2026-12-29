import type {
  ApiAccount,
  ApiErrorBody,
  ApiEvents,
  ApiMerchant,
  ApiShipment,
  ApiStoreAdded,
  KeyList,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

const OLD_OWNER = "07803333333";
let a: ApiWorld;
let key: string;
let partnerId: number;
let oldMerchant: number;
let app: ApiWorld["app"];
let next = 0;

beforeAll(async () => {
  a = await createApiWorld();
  app = a.app;
  key = (await a.newKey()).secret;
  const sql = `select merchant_id as id from merchant_members where phone = '07801111111'`;
  partnerId = (await a.b.owner.query(sql)).rows[0].id;
  await a.b.owner.query(
    `insert into partners (merchant_id, pays, requests_per_minute, created_by)
      select $1, 'merchant', 600, id from users limit 1`,
    [partnerId],
  );
  oldMerchant = await openAccount(OLD_OWNER);
});
afterAll(() => a.b.close());

const openAccount = async (phone: string): Promise<number> => {
  const { rows } = await a.b.owner.query(
    `insert into merchants (name, phone, branch_id) select 'متجر قديم', $1, branch_id
      from merchants where id = $2 returning id`,
    [phone, partnerId],
  );
  await a.b.owner.query(
    `insert into merchant_members (merchant_id, full_name, phone, job, powers, all_stores,
      discount_per_shipment, discount_per_day) values ($1, 'صاحبه', $2, 'owner', '{}', true, 0, 0)`,
    [rows[0].id, phone],
  );
  await a.b.owner.query(
    `insert into stores (merchant_id, name, branch_id)
      select id, name, branch_id from merchants where id = $1`,
    [rows[0].id],
  );
  return rows[0].id;
};
const merchant = (over: object = {}) => {
  next += 1;
  return {
    ...{ reference: `SHOP-${next}`, name: `متجر ${next}`, phone: `0782${4_000_000 + next}` },
    ...{ province: "البصرة", area: "الزبير", address: "السوق الكبير", ...over },
  };
};
const add = (over: object = {}, by = key) =>
  a.call<ApiMerchant & ApiErrorBody>("POST", "merchants", merchant(over), by);
const added = async (over: object = {}): Promise<number> => {
  const { status, body } = await add(over);
  expect(status).toBe(201);
  expect(body.id).not.toBeNull();
  return Number(body.id);
};
const ship = (forMerchant: number, by = key) =>
  a.call<ApiShipment & ApiErrorBody>("POST", "shipments", a.order(), by, forMerchant);
const events = async () => {
  await a.settled();
  return (await a.call<ApiEvents>("GET", "events?limit=100", undefined, key)).body.items;
};
type Owner = Awaited<ReturnType<ApiWorld["app"]["join"]>>;
const asksOf = async (owner: Owner) => (await owner.must<KeyList>("GET", "keys")).asks;
const askOld = async () => {
  const { body } = await add({ reference: "OLD", phone: OLD_OWNER });
  return body;
};

describe("تجار الشريك", () => {
  test("يفتح حساب تاجر جديد بطلب واحد ويشحن باسمه فوراً، وإعادته لا تفتح ثانياً", async () => {
    const body = merchant();
    const first = await a.call<ApiMerchant>("POST", "merchants", body, key);
    expect(first).toMatchObject({ status: 201, body: { status: "active" } });
    const again = await a.call<ApiMerchant>("POST", "merchants", body, key);
    expect(again).toMatchObject({ status: 200, body: { id: first.body.id } });
    const id = Number(first.body.id);
    const { status, body: made } = await ship(id);
    expect(status).toBe(201);
    const { rows } = await a.b.owner.query(
      `select s.merchant_id, m.partner_id, m.phone, st.name from shipments s
        join merchants m on m.id = s.merchant_id join stores st on st.id = s.store_id
        where s.number = $1`,
      [made.number],
    );
    expect(rows).toEqual([
      { merchant_id: id, partner_id: partnerId, phone: body.phone, name: body.name },
    ]);
  });

  test("لا يرى باسم تاجر شحنات غيره، ولا يعمل باسم من ليس من تجاره", async () => {
    const [one, two] = [await added(), await added()];
    const { body } = await ship(one);
    const seen = (by?: number) => a.call("GET", `shipments/${body.number}`, undefined, key, by);
    expect((await seen(one)).status).toBe(200);
    expect((await seen(two)).status).toBe(404);
    expect((await seen()).status).toBe(404);
    expect((await ship(oldMerchant)).body.error.code).toBe("unknown_merchant");
  });

  test("ما لا يستطيعه مفتاح الشريك لا يستطيعه باسم تاجره", async () => {
    const id = await added();
    const { body } = await ship(id);
    const view = (await a.newKey({ work: "view" })).secret;
    const read = (by: string) =>
      a.call<ApiShipment>("GET", `shipments/${body.number}`, undefined, by, id);
    expect((await read(view)).body.fee).toBeNull();
    expect((await read(key)).body.fee).toEqual(expect.any(Number));
    expect((await ship(id, view)).status).toBe(403);
    const { body: account } = await a.call<ApiAccount>("GET", "account", undefined, view, id);
    expect(account.can).toEqual({ create_shipments: false, see_fees: false });
  });

  test("يفتح لتاجره متجراً ثانياً ويشحن منه باسمه، ولا يفتح لمن ليس من تجاره", async () => {
    const id = await added();
    const open = (name: string, by: number) =>
      a.call<ApiStoreAdded & ApiErrorBody>("POST", "stores", { name }, key, by);
    const { status, body } = await open("فرعه الثاني", id);
    expect([status, body.stores.length]).toEqual([201, 2]);
    const sent = await a.call<ApiShipment>(
      ...(["POST", "shipments", a.order({ store_id: body.store.id }), key, id] as const),
    );
    expect(sent.body.store_id).toBe(body.store.id);
    // صار له متجران، فيلزم رقم المتجر كما في كل حساب له أكثر من متجر
    expect((await ship(id)).body.error.code).toBe("store_required");
    expect((await open("ليس من تجاره", oldMerchant)).body.error.code).toBe("unknown_merchant");
  });

  test("لحساب شريك وبمفتاح حقيقي لكل متاجره", async () => {
    const id = await added();
    const trial = (await a.newKey({ mode: "test" })).secret;
    expect((await add({}, trial)).body.error.code).toBe("live_key_only");
    expect((await ship(id, trial)).body.error.code).toBe("live_key_only");
    await a.b.owner.query("update partners set stopped_at = now()");
    expect((await add()).body.error.code).toBe("not_a_partner");
    expect((await ship(id)).body.error.code).toBe("unknown_merchant");
    await a.b.owner.query("update partners set stopped_at = null");
    expect((await ship(id)).status).toBe(201);
  });

  test("سعره المتفق عليه لمن فتح حساباتهم، وما اتُفق عليه مع التاجر نفسه قبله", async () => {
    const id = await added();
    const fee = async () => {
      const place = { province: "البصرة", area: "الزبير" };
      return (await a.call<{ fee: number }>("POST", "quotes", place, key, id)).body.fee;
    };
    const agree = async (merchantId: number, amount: number) => {
      const { rows } = await a.b.owner.query(
        `insert into agreements (merchant_id, status, starts_at, reason, prepared_by, prepared_by_name,
            decided_by, decided_by_name, decided_at)
          select $1, 'agreed', now() - interval '1 hour', 'تجربة', p.id, p.full_name,
            d.id, d.full_name, now()
          from users p join users d on d.id <> p.id limit 1 returning id`,
        [merchantId],
      );
      await a.b.owner.query("insert into agreement_rates (agreement_id, fee) values ($1, $2)", [
        rows[0].id,
        amount,
      ]);
    };
    const general = await fee();
    await agree(partnerId, 3250);
    expect(general).not.toBe(3250);
    expect(await fee()).toBe(3250);
    await agree(id, 3750);
    expect(await fee()).toBe(3750);
  });
});

describe("تاجر له حساب عندنا", () => {
  test("لا يعمل الشريك باسمه ولا يعرف رقمه حتى يوافق برمز، ويخرج متى شاء", async () => {
    const asked = await askOld();
    expect(asked).toMatchObject({ id: null, status: "waiting" });
    expect(await askOld()).toMatchObject({ status: "waiting" });
    expect((await ship(oldMerchant)).status).toBe(404);

    const owner = await app.join(OLD_OWNER);
    const asks = await asksOf(owner);
    expect(asks).toHaveLength(1);
    const path = `partner-asks/${asks[0]?.id}/answer`;
    expect((await owner.call("POST", path, { agree: true })).statusCode).toBe(409);
    await a.b.owner.query("delete from login_throttle where key like 'code:%'");
    await owner.must("POST", "owner-code");
    await owner.must("POST", path, { agree: true, code: app.codeOf(OLD_OWNER) });
    expect(await asksOf(owner)).toEqual([]);
    expect((await ship(oldMerchant)).status).toBe(201);
    expect(await askOld()).toMatchObject({ id: oldMerchant, status: "active" });

    const { keys } = await owner.must<KeyList>("GET", "keys");
    const link = keys.find(({ isPartner }) => isPartner);
    expect(link).toBeDefined();
    const url = { url: "https://shop.example.com/hook" };
    expect((await owner.call("PUT", `keys/${link?.id}/webhook`, url)).json().code).toBe(
      "partner_key",
    );
    await owner.must("POST", `keys/${link?.id}/stop`);
    expect((await ship(oldMerchant)).status).toBe(404);
    expect(await askOld()).toMatchObject({ id: null, status: "ended" });

    const told = (await events()).filter(({ type }) => type === "merchant.updated");
    expect(told.map(({ data }) => data.status)).toEqual(["active", "ended"]);
  });

  test("لا يُسأل ثانية قبل أسبوع من رفضه", async () => {
    await a.b.owner.query("update partner_links set decided_at = now() - interval '8 days'");
    expect(await askOld()).toMatchObject({ status: "waiting" });
    const owner = await app.join(OLD_OWNER);
    const [ask] = await asksOf(owner);
    await owner.must("POST", `partner-asks/${ask?.id}/answer`, { agree: false });
    expect(await askOld()).toMatchObject({ status: "refused" });
    // ولا برقم آخر عند الشريك
    const again = await add({ reference: "OLD-2", phone: OLD_OWNER });
    expect(again).toMatchObject({ status: 409, body: { error: { code: "merchant_said_no" } } });
    expect(await asksOf(owner)).toEqual([]);
  });
});

test("ما يحدث عند تجاره يصل عنوانه الواحد، ومعه لمن هو", async () => {
  const [one, two] = [await added(), await added()];
  await a.b.owner.query("select tell_merchant($1, null, 'live', 'shipment.arrived', '{}')", [one]);
  await a.b.owner.query("select tell_merchant($1, null, 'live', 'shipment.lost', '{}')", [two]);
  await a.b.owner.query("select tell_merchant($1, null, 'live', 'shipment.lost', '{}')", [
    oldMerchant,
  ]);
  const mine = (await events()).filter(({ type }) => type.startsWith("shipment."));
  expect(mine.map(({ merchant_id, type }) => [merchant_id, type])).toEqual([
    [one, "shipment.arrived"],
    [two, "shipment.lost"],
  ]);
});
