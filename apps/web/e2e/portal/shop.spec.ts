import { type Browser, expect, test } from "@playwright/test";
import { shot, shotAll } from "../helpers.ts";
import {
  ACCOUNTANT,
  firstTime,
  ORDERS_FILE,
  OWNER,
  openSection,
  own,
  PACKING,
} from "./merchant.ts";

test.describe("صاحب الحساب", () => {
  test.use({ storageState: OWNER.session });

  test("طلبات من Excel: يرى ما قُرئ، يصحح سطراً من الشاشة، ثم يضيف الجاهز", async ({ page }) => {
    await page.goto("/orders/new");
    await page.getByRole("link", { name: "طلبات كثيرة؟ من Excel" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "طلبات من Excel" })).toBeVisible();
    await page.getByLabel("من أي متجر؟").selectOption({ index: 1 });
    await page.locator("input[type=file]").setInputFiles({
      ...{ name: "طلبات اليوم.csv", mimeType: "text/csv" },
      buffer: Buffer.from(ORDERS_FILE),
    });
    await expect(page.getByRole("heading", { name: "جاهز: 2 من 4" })).toBeVisible();
    await expect(page.getByText("مجموع ما يدفعه زبائنها: 105,000")).toBeVisible();
    await shotAll(page, "upload");

    await page.getByRole("button", { name: /صححه.*السطر 5/ }).click();
    const row = page.getByRole("dialog");
    await expect(row.getByText("لم نفهم «ثلاثون»")).toBeVisible();
    const amount = row.getByRole("textbox", { name: "المبلغ" });
    await amount.fill("ثلاثين");
    await row.getByRole("button", { name: "احفظ السطر" }).click();
    // ما زال خطأ: يبقى أمامه بسببه الجديد
    await expect(row.getByText("لم نفهم «ثلاثين»")).toBeVisible();
    await shot(page, "upload-correct");
    await amount.fill("30000");
    await row.getByRole("button", { name: "احفظ السطر" }).click();
    await expect(page.getByRole("heading", { name: "جاهز: 3 من 4" })).toBeVisible();
    await page.getByRole("button", { name: "أضف الجاهز (3)" }).click();
    await expect(page.getByText("أُضيف 3 طلبات، وهي عندك الآن")).toBeVisible();
    await page.goto("/orders?q=07701230004");
    await expect(page.getByRole("row", { name: /نور علي.*30,000/ })).toBeVisible();
  });

  test("بضاعة محفوظة وزبون سابق يكتبان الطلب معه، والأجرة تُزاد على الثمن", async ({ page }) => {
    await page.goto("/goods");
    for (const [name, price] of [
      ["قميص قطن أزرق", "25000"],
      ["حزام جلد", "12000"],
    ] as const) {
      await page.getByLabel("اسمها").fill(name);
      await page.getByLabel("ثمن القطعة").fill(price);
      await page.getByRole("button", { name: "أضفها" }).click();
      await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
    }
    await shotAll(page, "goods");

    // الإدارة تختار من إعداداتها أن تُطلب الصورة
    await page.route("**/api/merchant-app/goods-asked*", (route) =>
      route.fulfill({ json: { value: "optional", photo: "required", from: 0, to: 0 } }),
    );
    await openSection(page, "الزبائن");
    await page
      .getByRole("link", { name: /طلب جديد إلى/ })
      .first()
      .click();
    await expect(page.getByLabel("هاتف الزبون")).not.toHaveValue("");
    await page.getByLabel("من أي متجر؟").selectOption({ index: 1 });
    await page.getByLabel("ماذا في الطرد؟").selectOption({ label: "قميص قطن أزرق (25,000)" });
    await page.getByRole("button", { name: "زد قميص قطن أزرق" }).click();
    await page.getByLabel("ومعها").selectOption({ label: "حزام جلد (12,000)" });
    await expect(page.getByLabel("ثمن البضاعة")).toHaveValue("62000");
    const net = page.getByRole("definition").filter({ hasText: "62,000" });
    await expect(net).toBeVisible();
    await page.getByLabel("صورة البضاعة").setInputFiles("../../mobile/e2e/photos/box.jpg");
    await expect(page.getByRole("img", { name: "الصورة 1" })).toBeVisible();
    await shotAll(page, "goods-order");
    await page.getByRole("button", { name: "احفظ الطلب" }).click();
    await expect(page.getByText("الطلب عندك الآن، ولم يُرسل بعد.")).toBeVisible();
    await page.getByRole("link", { name: "افتح الطلب" }).click();
    await expect(page.getByText("قميص قطن أزرق ×2، حزام جلد")).toBeVisible();
    await expect(page.getByRole("img", { name: "الصورة 1" })).toBeVisible();
  });

  test("كل عدد في التقرير يفتح طلباته نفسها", async ({ page }) => {
    await page.goto("/report");
    const back = page.getByRole("link", { name: /^رجعت \d/ });
    const count = Number((await back.innerText()).replace(/\D/g, ""));
    expect(count).toBeGreaterThan(0);
    await back.click();
    await expect(page.getByRole("heading", { level: 1, name: "الطلبات" })).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(Math.min(count, 50));
  });

  test("مفتاح ربط: يظهر مرة واحدة، ثم يجرّبه بطلب يمر بكل خطواته", async ({ page }) => {
    await page.goto("/link/new");
    await page.getByLabel("اسمه").fill("موقع المتجر");
    await page.getByRole("button", { name: "أنشئ المفتاح" }).click();
    await expect(page.getByText(/dahab_test_/)).toBeVisible();
    await shotAll(page, "key-made");
    await page.getByRole("button", { name: "حفظته" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "موقع المتجر" })).toBeVisible();
    await expect(page.getByText(/dahab_test_/)).toHaveCount(0);
    await page.getByRole("button", { name: "جرّب الآن" }).click();
    await expect(page.getByText(/وصل الطلب التجريبي/)).toBeVisible();
    await shotAll(page, "key");
  });

  test("التنبيه يفتح ما يتحدث عنه، ويصير مقروءاً", async ({ page }) => {
    await page.goto("/notices");
    const unread = (await own<{ unread: number }>(page, "/notices/unread")).unread;
    expect(unread).toBeGreaterThan(0);
    await page.getByRole("link", { name: /^جديد/ }).first().click();
    await expect(page).not.toHaveURL(/notices$/);
    await expect
      .poll(async () => (await own<{ unread: number }>(page, "/notices/unread")).unread)
      .toBe(unread - 1);
  });
});

test("كل موظف يرى عمله وحده، ومن كتب رابط غيره قيل له ذلك", async ({ browser }) => {
  const menuOf = async (session: string, closed: string) => {
    const page = await pageOf(browser, session);
    await page.goto(closed);
    await expect(page.getByText("هذه الشاشة ليست من عملك")).toBeVisible();
    const menu = page.getByRole("navigation", { name: "الأقسام" }).first();
    return menu
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("title")));
  };
  const packing = await menuOf(PACKING.session, "/money");
  expect(packing).toEqual([
    "الرئيسية",
    "الطلبات",
    "للمندوب",
    "الراجع",
    "التنبيهات",
    "الزبائن",
    "التقرير",
  ]);
  const accountant = await menuOf(ACCOUNTANT.session, "/team");
  expect(accountant).toContain("المال");
  for (const name of ["للمندوب", "البضاعة", "الفريق", "الربط"])
    expect(accountant).not.toContain(name);
});

test("من دُعي لمحافظة واحدة يختار كلمته ويقبل، ثم يرى طلباتها وحدها", async ({ browser }) => {
  const owner = await pageOf(browser, OWNER.session);
  await owner.goto("/team");
  await owner.getByRole("button", { name: "موظف جديد" }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("اسمه").fill("نور جاسم");
  await dialog.getByLabel("رقم هاتفه").fill("07821999001");
  await dialog.getByRole("radio", { name: /إدخال الطلبات/ }).check();
  await dialog.getByText("صلاحيات أخرى").click();
  await dialog.getByLabel("كربلاء").check();
  await shot(owner, "team-member");
  await dialog.getByRole("button", { name: "أضفه" }).click();
  await expect(owner.getByText(/لمحافظات: كربلاء/)).toBeVisible();

  const page = await (await browser.newContext()).newPage();
  await firstTime(page, "07821999001");
  await page.getByRole("button", { name: "اقبل" }).click();
  await openSection(page, "الطلبات");
  const { items } = await own<{ items: { governorate: string }[] }>(page, "/shipments");
  expect(items.length).toBeGreaterThan(0);
  expect(items.every((order) => order.governorate === "karbala")).toBe(true);
});

async function pageOf(browser: Browser, session: string) {
  const context = await browser.newContext({ storageState: session });
  return context.newPage();
}
