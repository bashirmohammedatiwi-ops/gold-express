import { type Browser, expect, type Page, test } from "@playwright/test";
import { ADMIN, PASSWORD, shot, signedIn } from "./helpers.ts";

/** فرع كوفة وهمي ينتقل من النظام القديم. الأسماء والأرقام كلها مخترعة */
const BRANCH = "فرع الكوفة";
const TREASURER = { phone: "07700000008", password: PASSWORD };
const file = (...lines: string[]) => ({
  name: "old.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(lines.join("\n")),
});
const MERCHANTS = "رقم التاجر القديم,اسم التاجر,هاتف المالك,اسم المتجر,العنوان";
const SHIPMENTS =
  "رقم الشحنة القديم,رقم التاجر القديم,اسم المتجر,هاتف الزبون,اسم الزبون,المحافظة,المنطقة,العنوان,المبلغ,الأجرة,القطع,المكان,اسم المندوب,الاتجاه,الزيارات,هل حُسبت أجرة الراجع,تاريخ الإنشاء";
const DUES =
  "رقم التاجر القديم,رقم الشحنة القديم,السبب إذا لم يكن عن شحنة,التاريخ,المبلغ,الأجرة,الصافي (سالب إذا كان عليه),رقم الورقة الموقّعة";
const parcel = (number: string, name: string) =>
  `${number},1042,,07701234567,${name},النجف,حي السلام,قرب المدرسة,60000,5000,1,المخزن,,توصيل,0,لا,20/12/2026`;

type Session = Awaited<ReturnType<typeof signedIn>>;
async function openAs(browser: Browser, session: Session | string, path: string): Promise<Page> {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}
const panel = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });
const fill = async (page: Page, label: string | RegExp, value: string, button: string) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label).fill(value);
  await dialog.getByRole("button", { name: button }).click();
  await expect(dialog).toHaveCount(0);
};

test("ليلة نقل فرع من فتحه حتى موافقة الإدارة", async ({ browser, playwright, baseURL }) => {
  test.setTimeout(180_000);
  const origin = baseURL ?? "";
  const admin = await openAs(browser, ADMIN.session, "/branches");
  await admin.getByRole("button", { name: "فرع جديد" }).click();
  await admin.getByRole("dialog").getByLabel("اسم الفرع").fill(BRANCH);
  await admin.getByLabel("الرمز").fill("KUF");
  await admin.getByLabel("المحافظة").selectOption("najaf");
  await admin.getByLabel("كيف يبدأ؟").selectOption({ index: 1 });
  await shot(admin, "opening-branch-new");
  const created = admin.waitForResponse((r) => r.request().method() === "POST");
  await admin.getByRole("button", { name: "فتح الفرع" }).click();
  const { id: branchId } = await (await created).json();

  const hire = async (role: string, fullName: string, phone: string) => {
    const response = await admin.request.post("/api/users", {
      data: { role, fullName, phone, scope: "branch", regionId: null, branchId, stationId: null },
      headers: { origin },
    });
    const { temporaryPassword } = await response.json();
    return signedIn(playwright, origin, { phone, password: temporaryPassword });
  };
  const accountant = await openAs(
    browser,
    await hire("accountant", "رنا محسن الكوفي", "07711000001"),
    "/openings",
  );
  const manager = await openAs(
    browser,
    await hire("branch_manager", "وسام جبار الكوفي", "07711000002"),
    "/openings",
  );
  const store = await openAs(
    browser,
    await hire("operations", "حيدر سالم الكوفي", "07711000003"),
    "/openings",
  );

  // المحاسب يرفع الملفات، وسطر خطأ يُصحح ويُرفع الملف من جديد
  await accountant.getByRole("button", { name: "ابدأ برفع الملفات" }).click();
  const files = panel(accountant, "الملفات من النظام القديم");
  await files
    .getByLabel("ملف التجار والمتاجر")
    .setInputFiles(file(MERCHANTS, "1042,متجر ليان,07811000042,,النجف"));
  await expect(files.getByText("تاجر في الملف بلا حساب عندنا")).toBeVisible();
  await manager.reload();
  await manager.getByRole("button", { name: "أنشئ حساباتهم" }).click();
  await expect(manager.getByText("بلا حساب عندنا")).toHaveCount(0);
  const wrong = parcel("J-2", "زهراء").replace("60000", "ستون");
  await files
    .getByLabel("ملف الشحنات المفتوحة")
    .setInputFiles(file(SHIPMENTS, parcel("J-1", "أم حسين"), wrong));
  await files.getByRole("button", { name: "المرفوض 1" }).click();
  await expect(accountant.getByRole("dialog").getByText("السطر 3")).toBeVisible();
  await shot(accountant, "opening-refused");
  await accountant.keyboard.press("Escape");
  await files
    .getByLabel("ملف الشحنات المفتوحة")
    .setInputFiles(file(SHIPMENTS, parcel("J-1", "أم حسين"), parcel("J-2", "زهراء")));
  await expect(files.getByText("2 سطر من old.csv")).toBeVisible();
  await files.getByLabel("ملف ما للتاجر وما عليه").setInputFiles(file(MERCHANTS, "1042,ليان,,,"));
  await expect(files.getByRole("alert")).toBeVisible();
  await files.scrollIntoViewIfNeeded();
  await shot(accountant, "opening-wrong-file");
  await files
    .getByLabel("ملف ما للتاجر وما عليه")
    .setInputFiles(file(DUES, "1042,J-0,,15/12/2026,205000,5000,200000,"));
  await expect(files.getByText("1 سطر من old.csv")).toHaveCount(2);

  // المخزن يمسح
  await store.reload();
  await store.getByRole("button", { name: "ابدأ المسح" }).click();
  await expect(store.getByText("امسح أول شحنة")).toBeVisible();
  for (const [code, answer] of [
    ["J-1", "تمام"],
    ["J-0", "الملف يقول إنها سُلّمت"],
    ["J-2", "تمام"],
  ] as const) {
    await store.getByRole("button", { name: "اكتب الرقم" }).click();
    await store.getByLabel("رقم الشحنة").fill(code);
    await store.getByRole("button", { name: "سجّلها" }).click();
    await expect(store.getByRole("status")).toContainText(answer);
    await expect(store.getByRole("status")).toContainText(code);
    if (code !== "J-2") await shot(store, `opening-scan-${code}`);
  }
  await store.getByRole("button", { name: "إنهاء" }).click();

  // صندوق المحاسب: يعدّه، ويشهد المخزن، والإدارة تكتب رقم الدفتر دون أن ترى العدّ
  await accountant.getByRole("button", { name: "اكتب ما عددته" }).click();
  await fill(accountant, "ما عددته، د.ع", "300000", "احفظ عدّي");
  const treasurer = await openAs(
    browser,
    await signedIn(playwright, origin, TREASURER),
    "/settings/openings",
  );
  await shot(treasurer, "openings");
  await treasurer.getByRole("link", { name: `فتح نقل ${BRANCH}` }).click();
  await store.reload();
  await store.getByRole("button", { name: "أشهد" }).click();
  await shot(store, "opening-witness");
  await fill(store, "ما عددته، د.ع", "300000", "أشهد");
  await treasurer.getByRole("button", { name: "رقم الدفتر", exact: true }).click();
  await expect(treasurer.getByText("300,000")).toHaveCount(0);
  await fill(treasurer, "الرقم في الدفتر القديم، د.ع", "300000", "احفظ الرقم");

  await treasurer.getByRole("button", { name: "أدخل الأرقام" }).click();
  const figures = treasurer.getByRole("dialog");
  await figures.getByLabel(/^ما لتجار الفرع/).fill("200000");
  await figures.getByLabel(/^مال تجار الفرع الموجود/).fill("-90000");
  await shot(treasurer, "opening-figures");
  await figures.getByRole("button", { name: "احفظ الأرقام" }).click();
  await treasurer.getByRole("button", { name: "اكتب سبب الفرق" }).click();
  await treasurer.getByLabel("من أين جاء الفرق؟").fill("توريد 25 كانون الأول لم يُسجل عندنا");
  await fill(treasurer, "رقم الوثيقة التي تثبته", "و-77", "احفظ السبب");
  await treasurer.getByRole("button", { name: "ماذا قال؟" }).click();
  await treasurer.getByRole("dialog").getByRole("combobox").selectOption("confirmed");
  await treasurer.getByRole("dialog").getByRole("button", { name: "احفظ" }).click();
  await expect(treasurer.getByText("أكّد الرصيد")).toBeVisible();
  await shot(treasurer, "opening-office", true);

  // المدير يوقّع، والإدارة توافق
  await manager.setViewportSize({ width: 390, height: 844 });
  await manager.reload();
  await shot(manager, "opening-phone", true);
  await manager.setViewportSize({ width: 1280, height: 720 });
  await manager.reload();
  await manager.getByLabel(/^لا نقد في الطريق/).check();
  await shot(manager, "opening-manager", true);
  await manager.getByRole("button", { name: "أوقّع على نقل فرعي" }).click();
  await expect(manager.getByText("7 من 7")).toBeVisible();
  await admin.goto(treasurer.url());
  await expect(admin.getByText("7 من 7")).toBeVisible();
  await shot(admin, "opening-approve", true);
  await admin.getByRole("button", { name: "وافق على النقل" }).click();
  await admin.getByRole("button", { name: "أوافق" }).click();
  await expect(admin.getByText(`انتقل ${BRANCH} إلى النظام الجديد`)).toBeVisible();
  await shot(admin, "opening-done");

  // بعده تختفي شاشة النقل من قائمة الفرع
  await store.goto("/store");
  await expect(store.getByRole("link", { name: "نقل الفرع" })).toHaveCount(0);
});
