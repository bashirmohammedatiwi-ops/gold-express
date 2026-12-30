/** يوم كامل لكل دور جديد: المحاسب العام، وكاتب الشحنات، والإدارة العليا التي تطّلع ولا تغيّر */
import { notesOf, type TransferDetail } from "@dahab/shared";
import { type APIRequestContext, expect, type PlaywrightWorkerArgs, test } from "@playwright/test";
import { resetRequestCounts } from "../../api/test/e2e-database.ts";
import { ADMIN, openSection, shotAll, signedInOnce } from "./helpers.ts";
import { buttonsOf, openEveryScreen, sectionsOf } from "./people/looking.ts";

test.beforeAll(resetRequestCounts);

/** راجع apps/api/src/cli/demo/company.ts */
const GENERAL_ACCOUNTANT = "07700000012";
const CLERK = "07700000013";
const EXECUTIVE = "07700000014";
const REGION_EXECUTIVE = "07700000015";
/** محاسب فرع بغداد، ومديره وموظف مخزنه */
const KARKH = ["07791000011", "07791000010", "07791000012"];

type StoredSession = string | Awaited<ReturnType<typeof signedInOnce>>;
type Playwright = PlaywrightWorkerArgs["playwright"];
const sessionOf = (playwright: Playwright, baseURL: string | undefined, phone: string) =>
  signedInOnce(playwright, baseURL ?? "", phone);

/** توريد يخرج من فرع بغداد: تأمر به الإدارة، ويعدّه محاسبه ويختمه، ويشهد اثنان */
async function sendRemit(playwright: Playwright, baseURL = "") {
  const as = (storageState: StoredSession) =>
    playwright.request.newContext({ baseURL, storageState, extraHTTPHeaders: { origin: baseURL } });
  const [cashier, ...witnesses] = await Promise.all(
    KARKH.map(async (phone) => as(await signedInOnce(playwright, baseURL, phone))),
  );
  const admin = await as(ADMIN.session);
  if (!cashier) throw new Error("no cashier");
  const post = async <T>(who: APIRequestContext, path: string, data?: object): Promise<T> => {
    const done = await who.post(`/api/${path}`, data && { data });
    expect(done.ok(), await done.text()).toBe(true);
    return done.json();
  };
  const me = async (who: APIRequestContext) => (await (await who.get("/api/auth/me")).json()).user;
  const { branchId } = await me(cashier);
  const { id } = await post<TransferDetail>(admin, "cash-transfers", { kind: "remit", branchId });
  const step = (who: APIRequestContext, name: string, data?: object) =>
    post<TransferDetail>(who, `cash-transfers/${id}/${name}`, data);
  // المطلوب يظهر بعد أول عدّ، فيُرسل كما هو
  const { required } = await step(cashier, "count", { notes: { 50000: 1 } });
  const amount = required ?? 0;
  const { carriers } = await step(cashier, "count", { notes: notesOf(amount) });
  await step(cashier, "parcel", {
    seal: "S-9002",
    carrierId: carriers[0]?.id,
    witnessIds: await Promise.all(witnesses.map(async (who) => (await me(who)).id)),
  });
  for (const witness of witnesses) await step(witness, "witness");
  await step(cashier, "send");
  return { id, amount };
}

test("المحاسب العام يستلم توريد فرع، ثم يقرأ مركز الشركة وأرباحها ورسومها", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const { id, amount } = await sendRemit(playwright, baseURL);
  const context = await browser.newContext({
    storageState: await sessionOf(playwright, baseURL, GENERAL_ACCOUNTANT),
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("أهلاً");
  await expect(page.getByText("أرقام الشركة")).toBeVisible();
  await expect(page.getByText("…", { exact: true })).toHaveCount(0);
  await shotAll(page, "accounts-home");
  expect(await sectionsOf(page)).toEqual([
    "الرئيسية",
    "القسم المالي",
    "التقارير",
    "إدارة الطلبات",
    "إدارة التجار",
    "التعويضات والخصم",
  ]);

  // في الطريق نقد سيعدّه هو، فالموقف المالي يقف قبله ويقول له لماذا
  await page.getByRole("link", { name: "الموقف المالي" }).click();
  await expect(page.getByText(/بعده نقد لم تعدّه، في الطريق إليك/)).toBeVisible();
  await expect(page.getByText(/الطرفان متساويان/)).toBeVisible();
  await shotAll(page, "accounts-position");

  await page.goto("/");
  await page.locator(`a[href="/remit/${id}"]`).click();
  await expect(page.getByText("عدّ ما وصلك")).toBeVisible();
  await shotAll(page, "accounts-receive");
  for (const [note, count] of Object.entries(notesOf(amount))) {
    const name = `عدد فئة ${Number(note).toLocaleString("en")}`;
    await page.getByLabel(name, { exact: true }).fill(String(count));
  }
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(page.getByText("وصل", { exact: true }).first()).toBeVisible();
  await shotAll(page, "accounts-received");

  await openSection(page, "التقارير");
  await page.getByRole("link", { name: "الأرباح" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("الأرباح");
  await page.goto("/official-fees");
  await expect(page.getByRole("button", { name: "رسم جديد" })).toHaveCount(0);

  const screens = await openEveryScreen(page);
  for (const closed of ["/users", "/users/covers", "/settings/roles", "/settings/audit", "/cash"]) {
    expect(screens).not.toContain(closed);
  }
});

test("كاتب الشحنات يفتح على الوصل، ويكتب ويرفع ملفاً، ولا يرى المال", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    storageState: await sessionOf(playwright, baseURL, CLERK),
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForURL(/\/shipments\/entry$/);
  expect(await sectionsOf(page)).toEqual([
    "إدخال البيانات",
    "إدخال أكسل",
    "إدارة الطلبات",
    "إدارة التجار",
  ]);
  // لا يخزن ولا يوزع، فلا يُسأل عن مندوب ولا مخزن
  await expect(page.getByLabel("تُسند إلى المندوب")).toHaveCount(0);
  await expect(page.getByLabel("الطرود أمامي، وتدخل المخزن مع حفظها")).toHaveCount(0);

  const mark = String(Date.now()).slice(-7);
  const count = page.locator("header").getByRole("link", { name: /^\d+$/ });
  const before = Number(await count.textContent());
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  // اختيار التاجر يبدّل الرابط. لا نثبّت المحافظة من الرابط السابق فيضيع التاجر.
  await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeEnabled();
  await page.getByLabel("محافظة كل وصل").selectOption("najaf");
  await page.getByLabel("رقم الوصل", { exact: true }).fill(`${mark}-9`);
  await page.getByLabel("هاتف الزبون", { exact: true }).fill(`0773${mark}`);
  await page.getByLabel("المنطقة", { exact: true }).selectOption({ label: "حي السلام" });
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
  const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
  await amount.fill("45000");
  await shotAll(page, "clerk-entry");
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/shipments/entries") && response.request().method() === "POST",
  );
  await amount.press("Enter");
  const entry = await created;
  expect(entry.status(), await entry.text()).toBe(201);
  await expect(count).toHaveText(String(before + 1));

  await openSection(page, "إدخال أكسل");
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  await page.getByLabel("ملف الشحنات", { exact: true }).setInputFiles({
    name: "طلبات المساء.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `رقم الوصل,الاسم,الموبايل,المحافظة,المنطقة,العنوان,المبلغ\n${mark}-8,زبون,0774${mark},النجف,حي السلام,قرب المدرسة,30000`,
    ),
  });
  await page.waitForURL(/\/shipments\/files\/\d+$/);
  await page.getByRole("button", { name: "أنشئ شحنة واحدة" }).click();
  await expect(page.getByRole("button", { name: "أُنشئت: 1" })).toBeVisible();
  await shotAll(page, "clerk-file");

  // ما كتبه بمبلغه أمامه، وصفحة الشحنة بلا عمل مخزن
  await page.goto(`/shipments?q=${mark}-9`);
  await expect(page.locator("tbody tr").first()).toContainText("45,000");
  await shotAll(page, "clerk-list");
  await page.goto("/shipments?mine=true");
  await page.locator("tbody tr a").first().click();
  await expect(page.getByRole("region", { name: "أين هي ومالها" })).toBeVisible();
  await shotAll(page, "clerk-shipment");

  const screens = await openEveryScreen(page);
  expect(screens.filter((href) => /money|cash|payouts|remit|box|reports|users/.test(href))).toEqual(
    [],
  );
  await page.goto("/payouts");
  await expect(page.getByText("ليست من صلاحيتك")).toBeVisible();
});

test("الإدارة العليا تتابع كل شيء على الحاسوب والهاتف، ولا تجد زراً يغيّر شيئاً", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    storageState: await sessionOf(playwright, baseURL, EXECUTIVE),
  });
  const page = await context.newPage();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`);
  });
  await page.goto("/");
  await expect(page.getByText("أرقام اليوم")).toBeVisible();
  await expect(page.getByText("تحتاج قرارك")).toHaveCount(0);
  await shotAll(page, "executive-home");
  expect(await sectionsOf(page)).toEqual([
    "الرئيسية",
    "خريطة العمل",
    "التقارير",
    "إدارة الطلبات",
    "إدارة التجار",
  ]);

  await openSection(page, "خريطة العمل");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("خريطة العمل");
  await shotAll(page, "executive-map");
  await openSection(page, "التقارير");
  await shotAll(page, "executive-reports");

  await openSection(page, "إدارة الطلبات");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const found: Record<string, string[]> = { list: await buttonsOf(page) };
  await shotAll(page, "executive-list");
  // قراءة الشحنة تتيح ملف الملصقات وحده، ولا تُطبع شحنة انتهت.
  await page.goto("/shipments?open=true");
  await page.getByRole("button", { name: "حدد للطباعة", exact: true }).click();
  await page
    .getByRole("checkbox", { name: /^تحديد / })
    .first()
    .check();
  const selection = page.getByRole("group", { name: "إجراءات الشحنات المحددة" });
  const labels = selection.getByRole("link", { name: "الملصقات", exact: true });
  await expect(labels).toHaveAttribute("href", /^\/api\/labels\?numbers=\d+$/);
  await expect(selection.getByRole("button")).toHaveCount(1);
  await expect(selection.getByRole("button")).toHaveAccessibleName("ألغِ تحديدها كلها");
  await expect(page.getByRole("button", { name: /شحنات المخزن/ })).toHaveCount(0);
  const file = await page.request.get((await labels.getAttribute("href")) ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("application/pdf");
  await page.getByRole("button", { name: "ألغِ التحديد", exact: true }).click();
  await expect(selection).toHaveCount(0);
  await page.locator("tbody tr a").first().click();
  await expect(page.getByRole("region", { name: "أين هي ومالها" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  found.shipment = await buttonsOf(page);
  await shotAll(page, "executive-shipment");
  await openSection(page, "إدارة التجار");
  await page.locator("tbody tr a").first().click();
  await expect(page.getByText("بيانات التاجر")).toBeVisible();
  await page.waitForLoadState("networkidle");
  found.merchant = await buttonsOf(page);
  await shotAll(page, "executive-merchant");
  await page.goto("/branches/7");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("يوم فرع");
  await page.waitForLoadState("networkidle");
  found.branch = await buttonsOf(page);
  await shotAll(page, "executive-branch");
  expect(found).toEqual({ list: ["حدد للطباعة"], shipment: [], merchant: [], branch: [] });
  expect(writes).toEqual([]);

  await openEveryScreen(page);
  expect(writes).toEqual([]);
  // والهاتف: القائمة نفسها تحت الإبهام، ولا شاشة أعرض منه
  await page.setViewportSize({ width: 360, height: 780 });
  for (const href of [
    "/",
    "/reports/map",
    "/reports",
    "/reports/position",
    "/shipments",
    "/merchants",
  ]) {
    await page.goto(href);
    await page.waitForLoadState("networkidle");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    expect([href, wide]).toEqual([href, false]);
  }
});

test("إدارة عليا لإقليم ترى إقليمها وحده", async ({ browser, playwright, baseURL }) => {
  const context = await browser.newContext({
    storageState: await sessionOf(playwright, baseURL, REGION_EXECUTIVE),
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByText("أرقام اليوم")).toBeVisible();
  const branches = await (await page.request.get("/api/branches")).json();
  expect(branches.map(({ regionName }: { regionName: string }) => regionName)).toEqual(
    branches.map(() => "إقليم الفرات الأوسط"),
  );
  await shotAll(page, "executive-region");
  await page.goto("/reports/position");
  await expect(
    page.getByText("ليست من صلاحيتك").or(page.getByText(/للإدارة العامة/)),
  ).toBeVisible();
});
