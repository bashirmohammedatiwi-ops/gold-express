import type { CarrierRow, PortalHome, PortalParcel, PortalParcelFile } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, shotAll } from "../helpers.ts";
import { firstTime } from "../portal/merchant.ts";
import { BOSS, COMPANY, own, staffSite, WORKER } from "./company.ts";

const OTHER = { name: "البرق الأزرق", phone: "07829000031" };
const PHOTO = "../../mobile/e2e/photos/box.jpg";

const parcels = async (page: Page, view: string) =>
  (await own<{ items: PortalParcel[] }>(page, `/parcels?view=${view}`)).items;
const parcel = (page: Page, number: string) => own<PortalParcelFile>(page, `/parcels/${number}`);
const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
const record = async (page: Page) => {
  await page.getByRole("dialog").getByRole("button", { name: "سجّله" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};

async function carrierNamed(office: Page, name: string): Promise<number> {
  const { items } = await (await office.request.get("/api/carriers")).json();
  const found = (items as CarrierRow[]).find((one) => one.name === name);
  if (!found) throw new Error(`no carrier ${name}`);
  return found.id;
}

test("من تأكيد الاستلام حتى نهاية الشحنة: كل خبر من زره، والزبون يختفي حين تنتهي", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const worker = await browser.newContext({ storageState: WORKER.session });
  const page = await worker.newPage();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /3 شحنات تؤكدون استلامها/ })).toBeVisible();
  // الموظف لا يرى الحساب، لا رابطه ولا شاشته
  await expect(page.getByText("الحساب بيننا")).toHaveCount(0);
  await page.goto("/account");
  await expect(page.getByText("هذه الشاشة لمدير الشركة")).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: /3 شحنات تؤكدون استلامها/ }).click();

  const [failing, delivering, returning] = await parcels(page, "waiting");
  if (!failing || !delivering || !returning) throw new Error("demo data has no waiting parcels");
  const scan = page.getByLabel("امسح الملصق أو اكتب الرقم");
  await scan.fill("99999999");
  await scan.press("Enter");
  await expect(page.getByText(/ليست في ما خرج إليكم/)).toBeVisible();
  await scan.fill(failing.number);
  await scan.press("Enter");
  await expect(page.getByRole("button", { name: "أكّد استلام شحنة واحدة" })).toBeVisible();
  await shotAll(page, "carrier-journey-receive");
  await press(page, "علّم الكل");
  await press(page, "أكّد استلام 3 شحنات");
  await expect(page.getByText(/صارت بعهدتكم/)).toBeVisible();
  await expect(page.getByText("لا شيء ينتظر التأكيد.")).toBeVisible();

  // من القائمة: تعذر، مع سببه
  await page.goto("/shipments");
  await press(page, `سجّل ما حدث للشحنة ${failing.number}`);
  await page.getByRole("radio", { name: /تعذر التسليم/ }).check();
  await page.getByLabel("لماذا؟").selectOption({ label: "لا يرد" });
  await shotAll(page, "carrier-journey-failed");
  await record(page);
  const row = page.locator("tr", { hasText: failing.number });
  await expect(row.getByText("تعذر التسليم")).toBeVisible();
  await expect(row.getByText(/لا يرد/)).toBeVisible();

  // من صفحتها: صورة، ثم سُلّمت بمبلغها كاملاً
  const customer = delivering.customer;
  if (!customer) throw new Error("a waiting parcel must show its customer");
  await page.goto(`/shipments/${delivering.number}`);
  await expect(page.getByText(customer.name)).toBeVisible();
  await expect(page.getByRole("link", { name: customer.phone })).toHaveAttribute("href", /^tel:/);
  await page.getByLabel("صورة الإثبات").setInputFiles(PHOTO);
  await expect(page.getByText(/وصلتنا صورة/)).toBeVisible();
  await shotAll(page, "carrier-journey-parcel");
  await press(page, "سُلّمت للزبون");
  await expect(page.getByRole("dialog").getByText(/كاملة/)).toBeVisible();
  await shotAll(page, "carrier-journey-delivered");
  await record(page);
  await expect(page.getByText(/اختفت بيانات الزبون/)).toBeVisible();
  await expect(page.getByText(customer.name)).toHaveCount(0);
  const ended = JSON.stringify(await parcel(page, delivering.number));
  for (const gone of [customer.name, customer.phone, customer.address]) {
    expect(ended).not.toContain(gone);
  }
  await shotAll(page, "carrier-journey-ended");

  // لن تُسلَّم: ترجع إلينا، ثم أعادوها
  await page.goto(`/shipments/${returning.number}`);
  await press(page, "غير ذلك");
  await page.getByRole("radio", { name: /لن تُسلَّم/ }).check();
  await shotAll(page, "carrier-journey-other");
  await record(page);
  await press(page, "أعدتموها إلينا");
  await record(page);
  await expect(page.getByText("أعدتموها", { exact: true }).first()).toBeVisible();
  expect((await parcel(page, returning.number)).customer).toBeNull();
  await worker.close();

  // وموظفنا يرى ما سُجل ومن سجله، والصورة
  const staff = await browser.newContext({
    ...{ storageState: ADMIN.session, baseURL: staffSite(baseURL) },
  });
  const office = await staff.newPage();
  await office.goto(`/shipments/${delivering.number}`);
  await expect(office.getByText("إثبات التسليم")).toBeVisible();
  const picture = office.getByRole("list", { name: "الصور" }).getByRole("img").first();
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await shotAll(office, "staff-carrier-proof");
  await staff.close();
});

test("المدير يطابق كشفه، ويجيب عما سألناه، وموظفنا يحسم الفرق", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext({ storageState: BOSS.session })).newPage();
  await page.goto("/");
  await shotAll(page, "carrier-journey-home");
  await page.getByRole("link", { name: /في المطابقة بانتظار جوابكم/ }).click();
  await page
    .locator("tr", { hasText: `كشف ${COMPANY}.csv` })
    .getByRole("link")
    .click();
  await expect(page.getByText("هل قبض مندوبكم المبلغ كاملاً؟")).toBeVisible();
  await shotAll(page, "carrier-journey-difference");
  await page.locator("tr", { hasText: "ننتظر جوابكم" }).getByRole("button").click();
  await page.getByRole("radio", { name: /الصحيح عندنا نحن/ }).check();
  await page.getByLabel("ماذا عندكم؟").fill("دفع الزبون ناقصاً، والتاجر وافق بالهاتف");
  await shotAll(page, "carrier-journey-answer");
  await press(page, "أرسل الجواب");
  await expect(page.getByText(/التاجر وافق بالهاتف/)).toBeVisible();
  expect((await own<PortalHome>(page, "/home")).asked).toBe(0);
  const result = new URL(page.url()).pathname;

  // كشف ثانٍ بأعمدة لا نعرفها: يختارها مرة
  const [one] = await parcels(page, "ended");
  await page.goto("/reconciliation");
  await press(page, "طابق كشفاً");
  await page.getByLabel("ملف الكشف", { exact: true }).setInputFiles({
    ...{ name: "كشف الأسبوع.csv", mimeType: "text/csv" },
    buffer: Buffer.from(`س,ص,ع\n${one?.number},تم التسليم,${one?.cod}\n`),
  });
  await shotAll(page, "carrier-journey-upload");
  await press(page, "طابق");
  await expect(page.getByRole("dialog", { name: "أي عمود لأي شيء؟" })).toBeVisible();
  const columns = page.getByRole("dialog").getByRole("combobox");
  await columns.nth(0).selectOption({ label: "س" });
  await shotAll(page, "carrier-journey-columns");
  await page.getByLabel(/الحالة/).selectOption({ label: "ص" });
  await page.getByLabel(/المبلغ/).selectOption({ label: "ع" });
  await press(page, "طابق بهذه الأعمدة");
  await expect(page).toHaveURL(/\/reconciliation\/\d+$/);
  await expect(page.getByText("كشف الأسبوع.csv", { exact: false })).toBeVisible();
  await shotAll(page, "carrier-journey-second");

  // من عندنا: الجواب ظاهر في ملف الشركة، والفرق يُحسم
  const staff = await browser.newContext({
    ...{ storageState: ADMIN.session, baseURL: staffSite(baseURL) },
  });
  const office = await staff.newPage();
  const id = await carrierNamed(office, COMPANY);
  await office.goto(`/carriers/${id}`);
  await expect(office.getByText(/أجابت الشركة عن/)).toBeVisible();
  await office.goto(`/carriers/${id}${result}`);
  await shotAll(office, "staff-carrier-reconciliation");
  await office
    .locator("tr", { hasText: "أجابت الشركة" })
    .getByRole("button", { name: /^تابع/ })
    .click();
  await office.getByRole("radio", { name: /الصحيح عندنا/ }).check();
  await office.getByLabel("ملاحظة").fill("التاجر لم يوافق، والمبلغ كما هو");
  await shotAll(office, "staff-carrier-follow");
  await office.getByRole("dialog").getByRole("button", { name: "احفظ" }).click();
  await expect(office.getByRole("dialog")).toHaveCount(0);

  // وتقرأ الشركة ما قررناه بلا اسم من قرر
  await page.goto(`${result}?view=different`);
  await expect(page.getByText("التاجر لم يوافق، والمبلغ كما هو")).toBeVisible();
  await expect(page.getByText("الصحيح عندنا", { exact: true })).toBeVisible();

  // وحسابها كما هو عندنا
  await page.goto("/account");
  await expect(page.getByText("تدفعون لنا")).toBeVisible();
  await shotAll(page, "carrier-journey-account");
  await press(page, "كشف الحساب");
  const file = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: /Excel/ }).click();
  expect((await file).suggestedFilename()).toMatch(/\.xlsx$/);
  await staff.close();
  await page.context().close();
});

test("شركة ثانية لا ترى شيئاً من الأولى، ومن أخبارها من طريق آخر يقرأ فقط", async ({
  browser,
  page,
  baseURL,
}) => {
  const staff = await browser.newContext({
    ...{ storageState: ADMIN.session, baseURL: staffSite(baseURL) },
  });
  const office = await staff.newPage();
  await office.goto("/");
  const id = await carrierNamed(office, OTHER.name);
  const added = await office.request.post(`/api/carriers/${id}/users`, {
    headers: { origin: staffSite(baseURL) },
    data: { fullName: "ليث حميد", phone: OTHER.phone, job: "manager" },
  });
  expect(added.ok(), await added.text()).toBe(true);
  await staff.close();

  const boss = await (await browser.newContext({ storageState: BOSS.session })).newPage();
  await boss.goto("/");
  const theirs = (await parcels(boss, "all")).map(({ number }) => number);
  const { items } = await own<{ items: { id: number }[] }>(boss, "/reconciliations");
  expect(theirs.length).toBeGreaterThan(5);
  await boss.context().close();

  await firstTime(page, OTHER.phone);
  await expect(page.getByRole("heading", { level: 1, name: OTHER.name })).toBeVisible();
  await expect(page.getByText(/أخبار شحناتكم تصلنا/)).toBeVisible();
  const mine = (await parcels(page, "all")).map(({ number }) => number);
  expect(mine.filter((number) => theirs.includes(number))).toEqual([]);
  await page.goto("/shipments");
  await expect(page.getByRole("button", { name: /^سجّل ما حدث/ })).toHaveCount(0);
  await shotAll(page, "carrier-other-company");
  for (const address of [`/shipments/${theirs[0]}`, `/reconciliation/${items[0]?.id}`]) {
    await page.goto(address);
    await expect(page.getByText(/غير موجود/).first()).toBeVisible();
  }

  // لا شيء خرج إليهم: لا «0» وحده تحت العنوان
  const home = await own<{ counts: object }>(page, "/home");
  await page.route("**/api/carrier-app/home", (route) =>
    route.fulfill({ json: { ...home, counts: { ...home.counts, waiting: 0 } } }),
  );
  await page.goto("/receive", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "تأكيد الاستلام" })).toBeVisible();
  await expect(page.getByRole("banner").getByText("0", { exact: true })).toHaveCount(0);
});
