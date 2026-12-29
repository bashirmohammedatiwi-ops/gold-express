import type {
  OwnOrderPresets,
  OwnOrderTemplate,
  OwnSalesChannel,
  OwnStoreAdded,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let first: number;
let second: number;

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  first = await m.store("الأول");
  second = await m.store("الثاني");
});
afterAll(() => b.close());

const list = (device: Device, storeId?: number) =>
  device.must<OwnOrderPresets>("GET", storeId ? `presets?storeId=${storeId}` : "presets");
const template = (storeId: number | null, channelId: number | null = null) => ({
  name: "كأس زجاج",
  storeId,
  channelId,
  pieces: 2,
  description: "كأس",
  codAmount: 12_500,
  fragile: true,
  parcelSize: "small",
});

test("قنوات مشتركة في المتجر ونماذج شخصية حتى بين موظفين فيه", async () => {
  const manager = await m.hire("store_manager", [first]);
  const entry = await m.hire("order_entry", [first]);
  const viewer = await m.hire("viewer", [first]);
  const name = "السوق";
  const channel = await manager.device.must<OwnSalesChannel>("POST", "channels", {
    storeId: first,
    name,
  });
  const own = await m.owner.must<OwnOrderTemplate>(
    "POST",
    "templates",
    template(first, channel.id),
  );
  const mine = await entry.device.must<OwnOrderTemplate>(
    "POST",
    "templates",
    template(first, channel.id),
  );
  expect(await list(entry.device)).toMatchObject({ templates: [mine] });
  expect((await list(m.owner, first)).templates).toContainEqual(own);
  expect((await list(m.owner, first)).templates).not.toContainEqual(mine);
  expect((await list(viewer.device)).channels).toContainEqual(channel);
  expect((await list(viewer.device)).templates).toEqual([]);
  expect((await entry.device.call("POST", "channels", { storeId: first, name })).statusCode).toBe(
    403,
  );
  expect((await entry.device.call("DELETE", `channels/${channel.id}`)).statusCode).toBe(403);
  expect((await viewer.device.call("POST", "templates", template(first))).statusCode).toBe(403);
  expect((await m.owner.call("DELETE", `templates/${mine.id}`)).statusCode).toBe(404);
  expect((await m.stranger.call("DELETE", `channels/${channel.id}`)).statusCode).toBe(404);
  expect((await m.stranger.call("GET", `presets?storeId=${first}`)).statusCode).toBe(422);
  expect((await manager.device.call("GET", `presets?storeId=${second}`)).statusCode).toBe(422);
  expect(
    (await manager.device.call("POST", "channels", { storeId: second, name })).statusCode,
  ).toBe(422);
  expect((await m.owner.call("GET", "presets")).statusCode).toBe(422);
  const other = await m.owner.must<OwnSalesChannel>("POST", "channels", { storeId: second, name });
  expect((await manager.device.call("DELETE", `channels/${other.id}`)).statusCode).toBe(404);
  expect((await m.owner.call("POST", "templates", template(second, channel.id))).statusCode).toBe(
    422,
  );
  expect(await m.query(b.shop, "select id from merchant_order_templates", entry.id)).toEqual([
    { id: mine.id },
  ]);
  expect(
    await m.query(b.shop, `select id from merchant_sales_channels where id=${other.id}`, entry.id),
  ).toEqual([]);
});

test("الاسم محفوظ مرة واحدة للمتجر الافتراضي، والتعطيل يحفظ التاريخ ولا يعيد ربط القناة", async () => {
  const by = m.stranger;
  const body = { storeId: null, name: "Shop" };
  const both = await Promise.all(
    ["Shop", " shop "].map((name) => by.call("POST", "channels", { ...body, name })),
  );
  expect(both.map((response) => response.statusCode).sort()).toEqual([201, 422]);
  const [channel] = (await list(by)).channels;
  if (!channel) throw new Error("missing channel");
  const draft = template(null, channel.id);
  const saved = await by.must<OwnOrderTemplate>("POST", "templates", draft);
  expect((await by.call("POST", "templates", draft)).statusCode).toBe(422);
  const count = await m.logged("own_presets.channel_disabled");
  await by.must("DELETE", `channels/${channel.id}`);
  expect((await by.call("DELETE", `channels/${channel.id}`)).statusCode).toBe(404);
  expect(await m.logged("own_presets.channel_disabled")).toBe(count + 1);
  const fresh = await by.must<OwnSalesChannel>("POST", "channels", body);
  expect(fresh.id).not.toBe(channel.id);
  expect(await list(by)).toEqual({ templates: [{ ...saved, channelId: null }], channels: [fresh] });
  expect((await by.call("POST", "templates", { ...draft, name: "اسم جديد" })).statusCode).toBe(422);
  await by.must("DELETE", `templates/${saved.id}`);
  expect((await list(by)).templates).toEqual([]);
  const { rows } = await b.owner.query(
    "select channel_id,is_active from merchant_order_templates where id=$1",
    [saved.id],
  );
  expect(rows).toEqual([{ channel_id: channel.id, is_active: false }]);
  const again = await by.must<OwnOrderTemplate>("POST", "templates", template(null, fresh.id));
  const { stores } = await by.must<OwnStoreAdded>("POST", "stores", {
    name: "المتجر الثاني",
    address: null,
  });
  const main = stores.find((store) => store.name !== "المتجر الثاني");
  if (!main) throw new Error("missing main store");
  expect(await list(by, main.id)).toEqual({
    templates: [{ ...again, storeId: main.id }],
    channels: [{ ...fresh, storeId: main.id }],
  });
});

test("لا يقبل النموذج بيانات الزبون أو قيمًا لا تصح عند كتابة الشحنة", async () => {
  for (const over of [
    { recipientName: "اسم تجريبي" },
    { address: "عنوان تجريبي" },
    { pieces: 0 },
    { pieces: 1000 },
    { codAmount: -1 },
    { codAmount: 1251 },
    { description: "س".repeat(301) },
    { parcelSize: "other" },
  ]) {
    const response = await m.owner.call("POST", "templates", { ...template(second), ...over });
    expect(response.statusCode, response.body).toBe(422);
  }
  const accountant = await m.hire("accountant");
  expect(await m.query(b.shop, "select id from merchant_sales_channels", accountant.id)).toEqual(
    [],
  );
  expect((await accountant.device.call("GET", `presets?storeId=${first}`)).statusCode).toBe(403);
});

test("النموذج يحفظ طريقة إضافة الأجرة لمن يراها وبثمن موجب فقط", async () => {
  const draft = { ...template(second), name: "مع الأجرة", addsFee: true };
  const { device: entry } = await m.hire("order_entry", [second]);
  expect((await entry.call("POST", "templates", draft)).statusCode).toBe(403);
  const fixed = await entry.must<OwnOrderTemplate>("POST", "templates", template(second));
  expect(fixed.addsFee).toBe(false);
  const zero = await m.owner.call("POST", "templates", { ...draft, codAmount: 0 });
  expect(zero.statusCode).toBe(422);
  expect(zero.json().fields).toHaveProperty("codAmount");
  const saved = await m.owner.must<OwnOrderTemplate>("POST", "templates", draft);
  expect(saved).toMatchObject(draft);
  expect((await list(m.owner, second)).templates).toContainEqual(saved);
});
