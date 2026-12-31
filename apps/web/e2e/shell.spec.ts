/** إطار اللوحة الذي تأخذه كل شاشة: الأسماء، والفهرس، والحالات، وما لم يُحفظ، ولوحة المفاتيح */
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shot } from "./helpers.ts";

const TITLE = { level: 1 } as const;
const finder = (page: Page) => page.getByRole("dialog", { name: "اذهب إلى شاشة" });

async function openFinder(page: Page) {
  await expect(page.getByRole("heading", TITLE)).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(finder(page).getByRole("combobox")).toBeFocused();
}

/** عنوانها ما أمامها الآن لا اسمها: يوم التوزيع، والمهمة، والتذكرة، واسم صاحب الرئيسية */
const NAMED_BY_WORK = ["/", "/dispatch", "/follow-ups/task", "/support"];

for (const [user, { session }] of [
  ["الإدارة", ADMIN],
  ["مدير الفرع", MANAGER],
  ["المحاسب", CASHIER],
] as const) {
  test.describe(user, () => {
    test.use({ storageState: session });
    test.setTimeout(150_000);
    test("كل شاشة عنوانها اسمها في الفهرس، ولها شرح، وليست مغلقة عليه", async ({ page }) => {
      await page.goto("/account");
      await openFinder(page);
      const screens = await finder(page)
        .getByRole("option")
        .evaluateAll((options) =>
          options.map((option) => ({
            href: option.getAttribute("href") ?? "",
            label: option.querySelector("b")?.textContent ?? "",
          })),
        );
      expect(screens.length).toBeGreaterThan(10);
      for (const { href, label } of screens) {
        await page.goto(href);
        await expect(page.getByRole("button", { name: "شرح الشاشة" }), href).toBeVisible();
        await expect(page.getByText("ليست من صلاحيتك"), href).toHaveCount(0);
        if (NAMED_BY_WORK.includes(href)) continue;
        await expect.soft(page.getByRole("heading", TITLE), href).toHaveText(label);
      }
    });
  });
}

test.describe("بلوحة المفاتيح", () => {
  test.use({ storageState: ADMIN.session });

  test("كلمة قديمة تفتح الشاشة باسمها الجديد، ويبدأ Tab من أولها", async ({ page }) => {
    await page.goto("/account");
    await openFinder(page);
    await page.keyboard.type("تحميل موظف");
    await shot(page, "finder");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", TITLE)).toHaveText("خصم على موظف");
    await expect(page).toHaveTitle(/^خصم على موظف/);
    await expect(page.getByRole("main")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "شرح الشاشة" })).toBeFocused();
  });

  test("؟ يفتح الشرح والاختصارات، والخروج يعيد التركيز", async ({ page }) => {
    await page.goto("/payouts");
    await expect(page.getByRole("heading", TITLE)).toBeVisible();
    await page.keyboard.press("Shift+?");
    const help = page.getByRole("dialog", { name: "شرح الشاشة" });
    await expect(help).toContainText("مثال:");
    await expect(help).toContainText("تفتح أي شاشة باسمها");
    await shot(page, "help");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "شرح الشاشة" })).toBeFocused();
  });

  test("النافذة تبدأ من أول حقل، وتسأل قبل أن يضيع ما كُتب، ثم تعيد التركيز إلى زرها", async ({
    page,
  }) => {
    await page.goto("/merchants");
    const opener = page.getByRole("button", { name: "تاجر جديد" });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "تاجر جديد" });
    await expect(dialog.getByRole("textbox").first()).toBeFocused();
    await page.keyboard.type("متجر الاختبار");
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("alertdialog", { name: "لم تحفظ ما كتبته" })).toBeVisible();
    await shot(page, "unsaved-dialog");
    await dialog.getByRole("button", { name: "أكمل الكتابة" }).click();
    await expect(dialog.getByRole("textbox").first()).toHaveValue("متجر الاختبار");
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: "أغلق بلا حفظ" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
});

test.describe("ما لم يُحفظ", () => {
  test.use({ storageState: ADMIN.session });

  test("الرابط وزر الرجوع يسألان مرة واحدة", async ({ page }) => {
    await page.goto("/branches");
    await page.getByRole("link", { name: "فرع جديد" }).click();
    await expect(page.getByRole("heading", TITLE)).toHaveText("فرع جديد");
    const name = page.getByLabel("اسم الفرع");
    await name.fill("فرع لن يُحفظ");
    const asked = page.getByRole("dialog", { name: "لم تحفظ ما كتبته" });
    await page.getByRole("link", { name: "إدارة التجار", exact: true }).click();
    await shot(page, "unsaved-page");
    await asked.getByRole("button", { name: "أكمل الكتابة" }).click();
    await expect(name).toHaveValue("فرع لن يُحفظ");
    // goBack تنتظر انتقالاً، وهنا يوقفه السؤال
    await page.evaluate(() => history.back());
    await expect(asked).toBeVisible();
    await expect(page).toHaveURL(/branches\/new$/);
    await asked.getByRole("button", { name: "اخرج بلا حفظ" }).click();
    await expect(page).toHaveURL(/\/branches$/);
    // خرج منها، فلا يُسأل مرة ثانية
    await page.getByRole("link", { name: "إدارة التجار", exact: true }).click();
    await expect(page.getByRole("heading", TITLE)).toHaveText("التجار");
  });
});

test.describe("ثلاث حالات لا واحدة", () => {
  test.use({ storageState: CASHIER.session });

  test("شاشة ليست من عمله: يُقال له ذلك مرة واحدة", async ({ page }) => {
    await page.goto("/settings/roles");
    await expect(page.getByText("هذه الشاشة ليست من صلاحيتك")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "حاول مرة ثانية" })).toHaveCount(0);
    await shot(page, "not-allowed");
    await openFinder(page);
    await page.keyboard.type("الأدوار");
    await expect(finder(page)).toContainText("لا شاشة بهذا الاسم عندك");
  });

  test("انقطعت الشبكة: ما حُمّل يبقى ومعه وقته، ويعود وحده", async ({ page, context }) => {
    await page.goto("/expenses");
    const rows = page.getByRole("row");
    await expect(rows.nth(1)).toBeVisible();
    const seen = await rows.count();
    await context.setOffline(true);
    const bar = page.getByRole("status").filter({ hasText: "انقطع الاتصال" });
    await expect(bar).toContainText(/ما تراه من \d/);
    await page.getByRole("button", { name: /آخر تحديث/ }).click();
    await expect(rows).toHaveCount(seen);
    await shot(page, "offline");
    await context.setOffline(false);
    await expect(bar).toHaveCount(0);
  });
});

test("كل صفحة محمية ولو انتهى رابطها بما يشبه اسم ملف، ولا تُوضع داخل صفحة غيرنا", async ({
  request,
}) => {
  for (const path of ["/", "/shipments/1000000008", "/shipments/1000000008.x", "/portal/a.b"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"], path).toBe("DENY");
  }
  // الكاميرا لمن يمسح وحده، والموقع لصفحة الزبون وحدها
  for (const [path, camera, place] of [
    ["/scans", "camera=(self)", "geolocation=()"],
    ["/portal/orders", "camera=(self)", "geolocation=()"],
    ["/t/a1B2c3D4e5F6g7H8", "camera=()", "geolocation=(self)"],
    ["/developers", "camera=()", "geolocation=()"],
  ] as const) {
    const policy = (await request.get(path)).headers()["permissions-policy"];
    expect(policy, path).toContain(camera);
    expect(policy, path).toContain(place);
  }
  // وصور الموقع تُفتح بأي اسم من أسمائه
  expect((await request.get("/diamond.svg")).status()).toBe(200);
});
