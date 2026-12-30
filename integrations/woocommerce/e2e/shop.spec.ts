/** من تنزيل الإضافة إلى طلب سُلّم، كما يفعلها صاحب متجر بلا مبرمج ثم زبونه */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { newTestKey, ourServer } from "./our-side.ts";

const ADMIN = { user: "admin", password: "shop-demo-2026" };
const ORDERS = "/wp-admin/admin.php?page=wc-orders";
const SETTINGS = "/wp-admin/admin.php?page=wc-settings&tab=integration&section=dahab_express";
const CUSTOMER = { first_name: "مريم", last_name: "حسن", phone: "07701234567" };

let key: string;
let ours: Awaited<ReturnType<typeof ourServer>>;
let admin: Page;

const shot = (page: Page, name: string) =>
  process.env.SHOTS
    ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })
    : undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  key = await newTestKey();
  ours = await ourServer(key);
  admin = await (await browser.newContext()).newPage();
  await admin.goto("/wp-login.php");
  await admin.getByLabel("Username or Email Address").fill(ADMIN.user);
  await admin.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await admin.getByRole("button", { name: "Log In" }).click();
  // يبدأ ردّ لوحة التحكم قبل ظهور شريطها، وقد يحوّلنا WooCommerce عند أول دخول.
  await admin.waitForURL("**/wp-admin/**", { waitUntil: "domcontentloaded" });
  await expect(admin.locator("#wpadminbar")).toBeVisible();
});

test("يرفع الملف، ويلصق المفتاح، فيرتبط المتجر", async () => {
  await admin.goto("/wp-admin/plugin-install.php?tab=upload");
  const file = { name: "dahab-express.zip", mimeType: "application/zip" };
  await admin.locator("#pluginzip").setInputFiles({ ...file, buffer: await ours.pluginFile() });
  await admin.getByRole("button", { name: "Install Now" }).click();
  await admin.getByRole("link", { name: "Activate Plugin" }).click();

  await admin.goto(SETTINGS);
  await paste(`${key.slice(0, -1)}!`);
  await expect(admin.getByText(/The key is wrong/)).toBeVisible();

  await paste(key);
  await expect(admin.getByText(/Connected to/)).toBeVisible();
  await expect(admin.getByText("News arrives within seconds.")).toBeVisible();
  // لحسابه متجران، فيسأله أيهما هذا
  const store = admin.getByLabel("Which of your stores is this?");
  await save(async () => {
    await store.selectOption({ index: 0 });
    await store.selectOption({ index: 1 });
  });
  await expect(admin.getByText("Your settings have been saved.")).toBeVisible();
  await shot(admin, "woo-settings");
});

test("زبون يشتري في الصفحة الجديدة، ويرى أجرة منطقته", async ({ browser }) => {
  const page = await withShirt(browser);
  await page.goto("/checkout/");
  await page.getByLabel("Email address").fill("maryam@example.com");
  await page.getByLabel("Governorate").selectOption({ label: "Basra" });
  await page.getByLabel("First name").fill(CUSTOMER.first_name);
  await page.getByLabel("Last name").fill(CUSTOMER.last_name);
  await page.getByLabel("Address and nearest landmark").fill("قرب جامع الرشيد");
  await page.getByLabel(/Phone/).fill(CUSTOMER.phone);
  await expect(page.getByLabel(/Phone/)).toHaveAttribute("required", "");
  await writeArea(page, page.getByLabel("Area or neighbourhood"));
  await expect(page.getByText("Home delivery").first()).toBeVisible();
  await expect(page.locator(".wc-block-components-totals-shipping")).toContainText(/[1-9],\d{3}/);
  await shot(page, "woo-checkout");
  await page.getByRole("button", { name: "Place Order" }).click();
  await expect(page.getByText(/order has been received/i).first()).toBeVisible();
});

test("وآخر في الصفحة القديمة", async ({ browser }) => {
  const page = await withShirt(browser);
  await page.goto("/old-checkout/");
  await page.locator("#billing_first_name").fill("علي");
  await page.locator("#billing_last_name").fill("كاظم");
  await page.locator("#billing_state").selectOption({ label: "Najaf" }, { force: true });
  await page.locator("#billing_address_1").fill("شارع السكة");
  await page.locator("#billing_phone").fill("07809998877");
  await page.locator("#billing_email").fill("ali@example.com");
  await writeArea(page, page.locator("#billing_city"));
  await page.locator("#billing_phone").click();
  await expect(page.locator(".woocommerce-shipping-totals")).toContainText(/[1-9],\d{3}/);
  await shot(page, "woo-old-checkout");
  await page.getByRole("button", { name: /place order/i }).click();
  await expect(page.getByText(/order has been received/i).first()).toBeVisible();
});

test("الطلبان عندنا شحنتان، والتسليم يكمل الطلب، والإلغاء يلغي الشحنة", async () => {
  await expect(async () => {
    await admin.goto(ORDERS);
    await expect(admin.getByText(/^TEST-/)).toHaveCount(2, { timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  await shot(admin, "woo-orders");

  const rows = admin.locator("tr.order-row, tr.type-shop_order");
  const [second, first] = [rows.nth(0), rows.nth(1)];
  const number = (await first.getByText(/^TEST-/).innerText()).trim();
  const sent = await ours.shipment(number);
  expect(sent).toMatchObject({
    ...{ name: "مريم حسن", phone: CUSTOMER.phone, province_code: "basra", status: "new" },
    ...{ address: "قرب جامع الرشيد", description: "1 × قميص قطن" },
  });
  expect(sent.area).not.toBeNull();
  // ما رآه الزبون هو ما يقبضه المندوب
  expect(sent.cod_amount).toBe(40_000 + (sent.fee ?? 0));

  await first.getByRole("link", { name: /مريم/ }).click();
  await expect(admin.locator("#dahab-express")).toContainText(number);
  await shot(admin, "woo-order");
  const label = await admin
    .getByRole("link", { name: "Print the label" })
    .evaluate((link: HTMLAnchorElement) => link.href);
  const file = await admin.request.get(label);
  expect(file.headers()["content-type"]).toBe("application/pdf");

  await ours.move(number, "picked_up", "arrived", "out_for_delivery", "delivered");
  await expect(async () => {
    await admin.reload();
    await expect(admin.locator("#order_status")).toHaveValue("wc-completed", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(admin.locator("#dahab-express")).toContainText("Delivered");
  await shot(admin, "woo-delivered");

  await admin.goto(ORDERS);
  const other = (await second.getByText(/^TEST-/).innerText()).trim();
  await second.getByRole("link", { name: /علي/ }).click();
  await admin.getByRole("link", { name: "Cancel the shipment" }).click();
  await expect(admin.locator("#dahab-express")).toContainText("Send to Dahab Express");
  expect((await ours.shipment(other)).status).toBe("cancelled");
  // وتُرسل من جديد برقم آخر
  await admin.getByRole("link", { name: "Send to Dahab Express" }).click();
  await expect(admin.locator("#dahab-express")).toContainText(/TEST-/);
  await expect(admin.locator("#dahab-express")).not.toContainText(other);
});

/** زر الحفظ يُفتح بعد أول تغيير تراه الصفحة، وقد يسبقها الاختبار */
async function save(change: () => Promise<unknown>): Promise<void> {
  const button = admin.getByRole("button", { name: "Save changes" });
  await expect(async () => {
    await change();
    await expect(button).toBeEnabled({ timeout: 500 });
  }).toPass();
  await button.click();
}
async function paste(text: string): Promise<void> {
  const field = admin.getByLabel("Key", { exact: true });
  await save(async () => {
    await field.fill("");
    await field.fill(text);
  });
}

async function withShirt(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/product/shirt/");
  // قد يظهر «عرض السلة» قبل حفظ الجلسة في نهاية طلب الإضافة. لا نسبق الحفظ إلى الدفع.
  const product = page.url();
  const [added] = await Promise.all([
    page.waitForResponse((reply) => reply.url() === product && reply.request().method() === "POST"),
    page.getByRole("button", { name: /add to cart/i }).click(),
  ]);
  expect(added.ok()).toBe(true);
  await added.finished();
  await expect(page.getByText(/view cart|1 in cart/i).first()).toBeVisible();
  return page;
}

/** المتصفح يعرض الاقتراح من قائمة، وهي ما نستطيع قراءته هنا */
async function writeArea(page: Page, field: ReturnType<Page["locator"]>): Promise<void> {
  await field.click();
  const list = await expect
    .poll(() => field.getAttribute("list"))
    .toBeTruthy()
    .then(() => field.getAttribute("list"));
  const area = await page.locator(`#${list} option`).first().getAttribute("value");
  await field.fill(area ?? "");
}
