/** تأسيس فرع وما يتبعه: مناطقه بين المركز والأطراف، ومساراته، وأجور مندوبيه */
import type { BranchRouteList, CourierAppDay, CourierRow } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER, phoneOf, shotAll, WAITING_COURIER_PHONE } from "./helpers.ts";

test.describe("الإدارة العامة", () => {
  test.use({ storageState: ADMIN.session });

  test("تفتح فرعاً كاملاً من شاشة واحدة، ثم تكمل ما نقصه وتبدأه", async ({ page }) => {
    await page.goto("/branches/new");
    const form = page.locator("form", { hasText: "أول موظفيه" });
    await form.getByLabel("اسم الفرع").fill("فرع الفلوجة");
    await form.getByLabel("الرمز").fill("FLJ");
    await form.getByLabel("المحافظة").selectOption("anbar");
    await form.getByLabel("الهاتف (اختياري)").fill("07701112233");
    await form.getByLabel("مدير الفرع (اختياري)").fill("سنان الراوي");
    await form.getByLabel("رقم مدير الفرع").fill("07901110001");
    await form.getByLabel("مندوب الربط (اختياري)").fill("ليث العاني");
    // رقم مستعمل: لا يُحفظ شيء، والسبب تحت حقله
    await form.getByLabel("رقم مندوب الربط").fill("07700000006");

    const dialog = page.getByRole("dialog");
    await page.getByRole("button", { name: "أضف مسارات" }).click();
    await dialog.getByLabel("ابحث بالاسم").fill("فرع ا");
    await dialog.getByRole("checkbox", { name: "فرع النجف" }).check();
    await dialog.getByLabel("ابحث بالاسم").fill("");
    await dialog.getByRole("checkbox", { name: "فرع بغداد" }).check();
    await dialog.getByLabel("شحنة المركز (د.ع)").fill("500");
    await dialog.getByLabel("شحنة الأطراف (د.ع)").fill("750");
    await dialog.getByLabel("ساعة الخروج (اختياري)").fill("08:30");
    await dialog.getByLabel("ساعات الطريق (اختياري)").fill("3");
    await shotAll(page, "branch-open-routes");
    await dialog.getByRole("button", { name: "أضف مسارات إلى فرعين" }).click();
    await expect(form.getByText("مندوبنا، المركز 500")).toHaveCount(2);

    await page.getByRole("button", { name: "اختر المناطق" }).click();
    await dialog.getByRole("checkbox", { name: /^القضاء الشمالي/ }).check();
    await dialog.getByRole("checkbox", { name: /^الريف/ }).check();
    await shotAll(page, "branch-open-areas");
    await dialog.getByRole("button", { name: "اختر منطقتين" }).click();
    await form.getByLabel("مناطق جديدة في المركز (اختياري)").fill("حي الضباط\nحي المعلمين");
    await form.getByLabel("أرقام العمل").selectOption({ label: "انسخها من فرع النجف" });
    await form.getByRole("button", { name: "فتح الفرع" }).click();
    await expect(form.getByText("رقم الموبايل مستعمل في حساب آخر")).toBeVisible();
    await shotAll(page, "branch-open");

    await form.getByLabel("رقم مندوب الربط").fill("07901110002");
    await form.getByRole("button", { name: "فتح الفرع" }).click();
    // كلمة سر لكل منهما، واحدة بعد الأخرى
    await expect(dialog).toContainText("سنان الراوي");
    await dialog.getByRole("button", { name: "سلّمتها، إغلاق" }).click();
    await expect(dialog).toContainText("ليث العاني");
    await dialog.getByRole("button", { name: "سلّمتها، إغلاق" }).click();
    await page.waitForURL(/\/branches\/\d+$/);
    const branchId = Number(page.url().split("/").at(-1));

    await expect(page.getByText("بقي 1")).toBeVisible();
    await expect(page.getByText("تنتقل إليه يوم يبدأ منطقتان")).toBeVisible();
    await expect(page.getByRole("button", { name: "ابدأ العمل فيه" })).toBeHidden();
    await shotAll(page, "branch-needs");
    const cashier = {
      ...{ role: "accountant", fullName: "شهد المحمدي", phone: "07901110003" },
      ...{ scope: "branch", regionId: null, branchId, stationId: null },
    };
    const headers = { origin: new URL(page.url()).origin };
    expect((await page.request.post("/api/users", { data: cashier, headers })).status()).toBe(201);
    await page.reload();
    await page.getByRole("button", { name: "ابدأ العمل فيه" }).click();
    await expect(dialog).toContainText("وتنتقل إليه منطقتان");
    await shotAll(page, "branch-start");
    await dialog.getByRole("button", { name: "ابدأ العمل فيه" }).click();
    await expect(page.getByRole("heading", { name: "قبل أن يبدأ الفرع" })).toBeHidden();
    await page.goto("/settings/areas?governorate=anbar");
    await expect(page.getByRole("row", { name: /القضاء الشمالي.*فرع الفلوجة/ })).toBeVisible();
  });

  test("تجعل كثيراً من المناطق أطرافاً مرة واحدة", async ({ page }) => {
    await page.goto("/settings/areas?governorate=najaf");
    await page.getByRole("button", { name: "حدد" }).click();
    await page.getByLabel("تحديد حي السلام").check();
    await page.getByLabel("تحديد حي الأمير").check();
    await expect(page.getByRole("status").filter({ hasText: "حددت منطقتين" })).toBeVisible();
    await shotAll(page, "areas-select");
    await page.getByRole("button", { name: "اجعلها الأطراف" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("أجرة الأطراف");
    await shotAll(page, "areas-zone-dialog");
    await dialog.getByRole("button", { name: "اجعلها الأطراف" }).click();
    // أجرة الأطراف في النجف أعلى، فيُرفض بأسمائها ولا يتغير شيء
    await expect(
      dialog
        .getByRole("alert")
        .or(dialog.getByText(/لم يتغير شيء/))
        .first(),
    ).toBeVisible();
  });
});

test.describe("الإدارة العامة، أرقام الشركة", () => {
  test.use({ storageState: ADMIN.session });

  test("عمولة الأطراف للشركة كلها من أرقام العمل", async ({ page }) => {
    await page.goto("/settings/work-rules");
    await page.getByRole("button", { name: "مكان بعمولة أخرى" }).click();
    await page.getByLabel("العمولة (د.ع)", { exact: true }).fill("3000");
    await page.getByText("عمولة المندوب حسب المكان").scrollIntoViewIfNeeded();
    await shotAll(page, "work-rules-rates");
  });
});

test.describe("مسارات الفروع", () => {
  test.use({ storageState: ADMIN.session });

  /** فرعان بلا مسار بينهما: التجربة تصل أكثر الفروع ببعضها */
  async function apart(page: Page): Promise<[string, string]> {
    const read = async <T>(path: string) => (await (await page.request.get(path)).json()) as T;
    const branches = await read<{ name: string }[]>("/api/branches");
    const ways = new Set<string>();
    for (let at = 1, left = 1; left > 0; at += 1) {
      const { items } = await read<BranchRouteList>(`/api/branch-routes?page=${at}`);
      for (const { fromBranchName, toBranchName } of items) {
        ways.add(`${fromBranchName}>${toBranchName}`);
      }
      left = items.length;
    }
    for (const { name: from } of branches) {
      const to = branches.find(({ name }) => name !== from && !ways.has(`${from}>${name}`));
      if (to) return [from, to.name];
    }
    throw new Error("every two branches have a route");
  }

  test("مسار جديد ذهاباً ورجوعاً، ثم يُعدّل وحده", async ({ page }) => {
    await page.goto("/branches/routes");
    await expect(page.getByRole("row").nth(1)).toBeVisible();
    await shotAll(page, "branch-routes");
    const [from, to] = await apart(page);
    await page.getByRole("button", { name: "مسار جديد" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("من فرع").selectOption({ label: from });
    await dialog.getByLabel("إلى فرع").selectOption({ label: to });
    await dialog.getByLabel("من يحملها؟").selectOption({ label: "حافلة" });
    await dialog.getByLabel("اسم الحافلة أو مكتبها").fill("حافلات الشمال");
    await dialog.getByLabel("شحنة المركز (د.ع)").fill("0");
    await dialog.getByLabel("شحنة الأطراف (د.ع)").fill("0");
    await dialog.getByLabel("مبلغ ثابت للرحلة (د.ع)").fill("25000");
    await dialog.getByLabel("ساعة الخروج (اختياري)").fill("20:00");
    await dialog.getByLabel("ساعات الطريق (اختياري)").fill("9");
    await dialog.getByLabel("الأحد").check();
    await dialog.getByLabel("الأربعاء").check();
    await shotAll(page, "branch-route-dialog");
    await dialog.getByRole("button", { name: "إضافة المسار" }).click();
    await expect(dialog).toBeHidden();
    await page.getByLabel("من يحملها").selectOption({ label: "حافلة" });
    await page.getByLabel("الفرع", { exact: true }).selectOption({ label: from });
    const mine = page.getByRole("row").filter({ hasText: "حافلات الشمال" });
    await expect(mine).toHaveCount(2);
    await page.getByRole("button", { name: `تعديل مسار من ${from} إلى ${to}` }).click();
    await dialog.getByLabel("مبلغ ثابت للرحلة (د.ع)").fill("30000");
    await dialog.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(dialog).toBeHidden();
    await expect(mine.filter({ hasText: "30,000" })).toHaveCount(1);
  });

  test("كلفة النقل تفتح رحلاتها، وكلفة رحلة تُغيَّر بسبب", async ({ page }) => {
    await page.goto("/reports/transport?from=today-30&to=today");
    await expect(page.getByRole("row").nth(1)).toBeVisible();
    await shotAll(page, "transport-routes");
    await page.getByRole("button", { name: "الفروع" }).click();
    await expect(page.getByRole("columnheader", { name: /دفعه على النقل/ })).toBeVisible();
    await shotAll(page, "transport-branches");
    await page.getByRole("row").nth(1).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/trips\?.*fromBranchId/);
    await expect(page.getByText(/رحلات انطلقت/)).toBeVisible();
    await shotAll(page, "trips-from-report");
    await page
      .getByRole("link", { name: /فتح الرحلة/ })
      .first()
      .click();
    await page.getByRole("button", { name: /غيّر الكلفة|اكتب كلفتها/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("الكلفة (د.ع)").fill("32500");
    await dialog.getByLabel("السبب").fill("استأجرنا سيارة ثانية");
    await shotAll(page, "trip-cost-dialog");
    await dialog.getByRole("button", { name: "احفظ الكلفة" }).click();
    await expect(page.getByText("كلّفت الشركة 32,500 د.ع")).toBeVisible();
    await shotAll(page, "trip-cost");
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("رحلة جديدة تأخذ موعدها ومن يحملها من مسارها", async ({ page }) => {
    await page.goto("/trips");
    // أي مسار يخرج من فرعنا مع حافلة أو شركة نقل
    const routes: BranchRouteList = await (await page.request.get("/api/branch-routes")).json();
    const hauled = routes.items.find(
      (route) => route.fromBranchName === "فرع النجف" && route.haulerName !== null,
    );
    if (!hauled) throw new Error("no hauled route from our branch");
    await page.getByRole("button", { name: "رحلة جديدة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("إلى فرع").selectOption({ label: hauled.toBranchName });
    await expect(dialog.getByText(`تحملها ${hauled.haulerName}`)).toBeVisible();
    await dialog.getByLabel("من يسلّمها").selectOption({ index: 1 });
    await expect(dialog.getByLabel("متى تصل؟")).not.toHaveValue("");
    await shotAll(page, "trip-from-route");
  });

  test("يرتب مندوبي الأطراف وحدها", async ({ page }) => {
    await page.goto("/dispatch/areas");
    await page.getByLabel("الموقع").selectOption({ label: "أطراف المحافظة" });
    await expect(page).toHaveURL(/zone=outskirts/);
    await shotAll(page, "dispatch-areas-outskirts");
  });

  test("يحدد أجر مندوب: راتب وعمولة تختلف في الأطراف وأجر الاستلام", async ({ page }) => {
    await page.goto("/couriers");
    await page
      .getByRole("button", { name: /^تعديل / })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "أجره وحد نقده" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("الاثنان", { exact: true }).click();
    await dialog.getByLabel("راتبه في الشهر (د.ع)").fill("600000");
    await dialog.getByLabel("عمولته عن كل تسليم (د.ع)").fill("1000");
    await dialog.getByRole("button", { name: "مكان بعمولة أخرى" }).click();
    await dialog.getByLabel("العمولة (د.ع)", { exact: true }).fill("1750");
    await dialog.getByLabel("أجره عن كل شحنة يستلمها من التاجر (د.ع)").fill("250");
    await shotAll(page, "courier-pay");
    await dialog.getByRole("button", { name: "حفظ" }).click();
    await expect(dialog).toBeHidden();
    await page
      .getByRole("button", { name: /^تعديل / })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "أجره وحد نقده" }).click();
    await expect(dialog.getByLabel("راتبه في الشهر (د.ع)")).toHaveValue("600000");
    await expect(dialog.getByLabel("العمولة (د.ع)", { exact: true })).toHaveValue("1750");
    // كما كان، فبقية التجربة تعدّ نقده بعمولة الفرع
    await dialog.getByText("عن كل شحنة", { exact: true }).click();
    await dialog.getByLabel("عمولته عن كل تسليم (د.ع)").fill("");
    await dialog.getByRole("button", { name: "أزل السطر 1" }).click();
    await dialog.getByLabel("أجره عن كل شحنة يستلمها من التاجر (د.ع)").fill("");
    await dialog.getByRole("button", { name: "حفظ" }).click();
    await expect(dialog).toBeHidden();
  });

  test("مندوب تحت مندوب رئيسي: يعطيه مما معه، ونقدهما يُعدّ معاً", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const phone = await phoneOf(playwright, String(baseURL), WAITING_COURIER_PHONE);
    const main = (await (await phone.get("/api/courier-app/day")).json()) as CourierAppDay;
    const [branch] = (await (await page.request.get("/api/branches")).json()) as { id: number }[];
    const rows = (await (
      await page.request.get(`/api/couriers?branchId=${branch?.id}`)
    ).json()) as CourierRow[];
    const under = rows.find(
      ({ courierId, state, day }) => courierId !== main.courierId && day && state !== "closed",
    );
    if (!under) throw new Error("no other courier is out");
    const choose = async (label: string) => {
      await page.goto("/couriers");
      await page.getByRole("button", { name: `تعديل ${under.courierName}` }).click();
      await page.getByRole("menuitem", { name: "مندوبه الرئيسي" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("يعمل تحت").selectOption({ label });
      if (label === main.courierName) await shotAll(page, "main-courier-dialog");
      await dialog.getByRole("button", { name: "حفظ" }).click();
      await expect(dialog).toBeHidden();
    };
    await choose(main.courierName);
    await expect(page.getByText(`تحت ${main.courierName}`)).toBeVisible();
    await shotAll(page, "couriers-under");

    const numbers = main.stops.slice(0, 2).map(({ number }) => number);
    const give = (courierId: string) =>
      phone.post("/api/courier-app/team/give", { data: { courierId, numbers } });
    expect(await (await give(under.courierId)).json()).toEqual({ moved: 2 });
    await page.goto(`/shipments/${numbers[0]}`);
    await expect(page.getByText(under.courierName).first()).toBeVisible();

    await page.goto(`/couriers/${main.courierId}`);
    await expect(page.getByText("يعمل تحته", { exact: true })).toBeVisible();
    await shotAll(page, "courier-team");
    await page.goto(`/cash?courierId=${under.courierId}`);
    await expect(page.getByText(`يعمل تحت ${main.courierName}، فنقده يُعدّ معه`)).toBeVisible();
    await shotAll(page, "cash-desk-team");
    await page.goto("/dispatch");
    // ما لم يُوزّع يُعطى من نافذة، وما وُزّع يُنقل من أخرى. كلتاهما تقول تحت من يعمل
    await page
      .getByRole("button", { name: /^(مندوب آخر|غيّر توزيع)/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toContainText(`تحت ${main.courierName}`);
    await shotAll(page, "dispatch-team");

    // كما كان، فبقية التجربة تعمل على قائمته
    expect(await (await give(main.courierId)).json()).toEqual({ moved: 2 });
    await choose("لا أحد، يعمل وحده");
    await expect(page.getByText(`تحت ${main.courierName}`)).toHaveCount(0);
  });
});
