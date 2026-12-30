import type { CarrierLine, CarrierRow, CarrierWork } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER, shot, signedInOnce } from "./helpers.ts";

const TREASURER_PHONE = "07700000008";
const NORTH = "سهم الشمال للتوصيل";
const BLUE = "البرق الأزرق";
/** تعمل من بوابتها */
const PALMS = "درب النخيل";

async function carrierNamed(page: Page, name: string): Promise<CarrierRow> {
  const { items } = await (await page.request.get("/api/carriers")).json();
  const found = (items as CarrierRow[]).find((carrier) => carrier.name === name);
  if (!found) throw new Error(`no carrier ${name}`);
  return found;
}

test.describe("الإدارة", () => {
  test.use({ storageState: ADMIN.session });

  test("القائمة والملف، ثم معنى حالتين جديدتين يحدّث ما انتظرهما", async ({ page }) => {
    await page.goto("/branches");
    await page.getByRole("link", { name: "شركات التوصيل" }).click();
    await expect(page.getByText(/حالتان من سهم الشمال/)).toBeVisible();
    await shot(page, "carriers", true);
    await page.getByRole("link", { name: `فتح ${NORTH}` }).click();
    await expect(page.getByText("الحساب بيننا")).toBeVisible();
    await shot(page, "carrier", true);

    await page.goto(`/carriers/${(await carrierNamed(page, NORTH)).id}/statuses`);
    await expect(page.getByRole("button", { name: "اختر المعنى أولاً" })).toBeDisabled();
    await page.getByLabel("معنى في الفرز").selectOption({ label: "تنقلها بين فروعها" });
    await page.getByLabel("معنى العنوان ناقص").selectOption({ label: "تعذر التسليم" });
    await page.getByLabel("سبب العنوان ناقص").selectOption({ label: "مشكلة عنوان" });
    await shot(page, "carrier-statuses", true);
    await page.getByRole("button", { name: "احفظ المعنيين، وحدّث 3 شحنات" }).click();
    await expect(page.getByText("حدد معنى الجديدة")).toBeHidden();
    await page.getByRole("button", { name: "تغيير معنى في الفرز" }).click();
    await expect(page.getByText(/يسري على ما يأتي بعد الحفظ فقط/)).toBeVisible();
    await shot(page, "carrier-status-change");
  });

  test("شركة جديدة لا تعمل قبل أن تكتمل خطواتها", async ({ page }) => {
    await page.goto("/carriers/new");
    await page.getByLabel("اسم الشركة").fill("نسيم الفرات");
    await page.getByLabel("هاتف من يسوّي الحساب").fill("0782 900 0021");
    await page.getByLabel("الفرع الذي يستلم منها").selectOption({ label: "فرع النجف" });
    await page.getByRole("radio", { name: /^بلا نظام/ }).check();
    await shot(page, "carrier-new", true);
    await page.getByRole("button", { name: "احفظ، والتالي" }).click();
    const start = page.getByRole("button", { name: "ابدأ العمل معها" });
    await expect(start).toBeDisabled();
    await page.getByLabel("المحافظة", { exact: true }).selectOption({ label: "دهوك" });
    await page.getByLabel("عن المركز").fill("5000");
    await page.getByLabel("عن الأطراف").fill("7000");
    await page.getByLabel("عن الراجع").fill("1000");
    await page.getByRole("button", { name: "احفظ الأسعار" }).click();
    await page.getByLabel(/أكثر ما يكون عندها/).fill("5000000");
    await page.getByRole("button", { name: "احفظ الحد" }).click();
    await expect(start).toBeEnabled();
    await shot(page, "carrier-setup", true);
    await start.click();
    await expect(page.getByRole("button", { name: "أوقف الإرسال إليها" })).toBeVisible();
  });

  test("مبلغ مختلف يُحسم فيدخل الحساب", async ({ page }) => {
    const { id } = await carrierNamed(page, NORTH);
    await page.goto(`/carriers/${id}/account?filter=disputed`);
    await page.getByRole("button", { name: /^احسم مبلغ/ }).click();
    await shot(page, "carrier-verdict");
    await page.getByRole("radio", { name: /مبلغنا نحن/ }).check();
    await page.getByLabel("كيف تأكدت؟").fill("اتصلنا بالزبون، ودفع المبلغ كاملاً");
    await page.getByRole("button", { name: "احسمه", exact: true }).click();
    await expect(page.getByText("لا بنود هنا.")).toBeVisible();
  });

  test("كشف الشركة أمام ما عندنا: لكل فرق سببه، ومبلغه المختلف يقف حتى يُحسم", async ({ page }) => {
    const { id } = await carrierNamed(page, PALMS);
    const lines = await page.request.get(`/api/carriers/${id}/lines?filter=open`);
    const { items } = (await lines.json()) as { items: CarrierLine[] };
    const line = items.find(({ kind }) => kind === "delivery");
    if (!line) throw new Error("demo data has no open delivery line");
    await page.goto(`/carriers/${id}`);
    await page.getByRole("link", { name: "المطابقة" }).click();
    await page.getByRole("button", { name: "طابق كشفاً" }).click();
    const rows = [
      "رقم الوصل,الحالة,المبلغ",
      `${line.number},تم التسليم,${line.cash - 1000}`,
      "99887766,تم التسليم,20000",
    ];
    await page.getByLabel("ملف الكشف", { exact: true }).setInputFiles({
      ...{ name: "كشف.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) },
    });
    await shot(page, "carrier-compare");
    await page.getByRole("button", { name: "طابق", exact: true }).click();
    await expect(page).toHaveURL(/\/reconciliation\/\d+$/);
    await expect(page.getByText("لا نعرف هذا الرقم", { exact: true })).toBeVisible();
    await expect(page.getByText("قبضت غير مبلغنا", { exact: true })).toBeVisible();
    await shot(page, "carrier-compared", true);
    await page.getByRole("button", { name: `أوقف مبلغ ${line.number}` }).click();
    await shot(page, "carrier-hold");
    await page.getByRole("button", { name: "أوقفه" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "افتحها" }).click();
    await expect(page.getByRole("link", { name: line.number })).toBeVisible();
    await expect(page.getByText(`تقول ${(line.cash - 1000).toLocaleString("en")}`)).toBeVisible();
  });
});

test.describe("الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("المخزن يمسح ويسلّم، والعهدة تنتقل حين تؤكد الشركة", async ({ page }) => {
    await page.goto("/store");
    const row = page.locator("li", { hasText: `سلّم ${BLUE}` });
    await expect(row.getByText(/على الرف/)).toBeVisible();
    await shot(page, "store-carriers", true);
    await row.getByRole("link", { name: "افتحها" }).click();
    const { id } = await carrierNamed(page, BLUE);
    const { user } = await (await page.request.get("/api/auth/me")).json();
    const path = `/api/carriers/${id}/work?branchId=${user.branchId}`;
    const work = (await (await page.request.get(path)).json()) as CarrierWork;
    const number = [...work.ready, ...work.barred][0]?.number ?? "";
    await page.getByRole("button", { name: "اكتب الرقم" }).click();
    await page.getByLabel("رقم الشحنة").fill(number);
    await page.getByRole("button", { name: "سجّلها" }).click();
    await expect(page.getByText("في القائمة", { exact: true })).toBeVisible();
    await shot(page, "carrier-give", true);
    await page.getByRole("button", { name: "سلّمت شحنة واحدة" }).click();
    await page.getByLabel("اسم مندوب الشركة الذي استلمها").fill("حيدر سعد");
    await page.getByRole("button", { name: "خرجت معه" }).click();
    await expect(page.getByText("لم تؤكدها بعد")).toBeVisible();
    await shot(page, "carrier-batch", true);
    await expect(page.getByRole("button", { name: "علّم ما أكدته الشركة" })).toBeDisabled();
    await page.getByRole("button", { name: "علّم الكل" }).click();
    const current = page
      .getByRole("list", { name: "من يحمل العهدة" })
      .locator('[aria-current="step"]');
    await expect(current).toContainText("تؤكد الشركة العدد");
    await page.getByRole("button", { name: "أكدت الشركة شحنة واحدة" }).click();
    // أبطئ طلب التأكيد نفسه. عبارة «صارت بعهدتها» ظاهرة في شريط الخطوات حتى قبل الإرسال.
    await page.route("**/api/carrier-batches/*/confirm", async (route) => {
      await new Promise((done) => setTimeout(done, 350));
      await route.continue();
    });
    const confirmed = page.waitForResponse("**/api/carrier-batches/*/confirm");
    await page.getByRole("button", { name: "صارت بعهدتها" }).click();
    const result = await confirmed;
    expect(result.ok(), await result.text()).toBe(true);
    await expect(page.getByRole("dialog", { name: "أكدت الشركة شحنة واحدة" })).toBeHidden();
    await expect(current).toContainText("صارت بعهدتها");
    await page.goto(`/shipments/${number}`);
    await expect(page.getByText(`شركة ${BLUE}`)).toBeVisible();
    await shot(page, "carrier-shipment", true);
  });

  test("المتابعة ترى الساكت عنها وتسجل ما قالته الشركة", async ({ page }) => {
    await page.goto("/follow-ups");
    const row = page.locator("li", { hasText: /بلا خبر منذ يوم/ });
    await shot(page, "carrier-silent", true);
    await row.getByRole("link", { name: "افتحها" }).click();
    await page.getByRole("button", { name: /^سجل خبراً عن/ }).click();
    await page.getByLabel("ماذا حدث؟").selectOption({ label: "سُلّمت" });
    await page.getByLabel("كم قبضت؟").fill("25000");
    await shot(page, "carrier-result");
    await page.getByRole("button", { name: "سجّل ما قالته" }).click();
    await expect(page.getByText("لا شحنات هنا.")).toBeVisible();
  });
});

test("سلّمت قسماً ورفض التاجر: قضية تقرر الإدارة من يدفع فرقها", async ({ browser }) => {
  const manager = await (await browser.newContext({ storageState: MANAGER.session })).newPage();
  const { id } = await carrierNamed(manager, BLUE);
  await manager.goto(`/carriers/${id}/parcels`);
  await manager
    .getByRole("button", { name: /^سجل خبراً عن/ })
    .first()
    .click();
  const title = await manager.getByRole("dialog").getByRole("heading").first().textContent();
  const number = title?.match(/\d{6,}/)?.[0] ?? "";
  await manager.getByLabel("ماذا حدث؟").selectOption({ label: "سُلّم قسم منها" });
  await manager.getByLabel("كم قبضت؟").fill("10000");
  await manager.getByRole("button", { name: "سجّل ما قالته" }).click();
  await expect(manager.getByText("بقي جواب التاجر")).toBeVisible();
  await shot(manager, "carrier-part-asked");
  const refused = await manager.request.post(`/api/shipments/${number}/calls`, {
    data: {
      ...{ requestId: crypto.randomUUID(), party: "merchant", result: "refused_amount" },
      ...{ cash: 10_000, note: "قال: لم أوافق على أقل من مبلغي", postponedTo: null, phone: null },
    },
  });
  expect(refused.ok(), await refused.text()).toBe(true);

  const page = await (await browser.newContext({ storageState: ADMIN.session })).newPage();
  await page.goto(`/shipments/${number}`);
  await page
    .getByRole("link", { name: /ورفض التاجر مبلغه/ })
    .first()
    .click();
  await shot(page, "carrier-part-case", true);
  await page.getByRole("button", { name: "قرّر" }).click();
  await page.getByLabel("ماذا تقرر؟").selectOption({ label: "تدفعه شركة التوصيل" });
  await page.getByLabel("السبب").fill("أقرّت الشركة أن مندوبها لم يسألنا");
  await shot(page, "carrier-part-decide");
  await page.getByRole("button", { name: "أؤكد" }).click();
  await expect(page.getByText(/تحملته شركة التوصيل/).first()).toBeVisible();
});

test("محاسب الإدارة يستلم الصافي ويُغلق الحساب", async ({ browser, playwright, baseURL }) => {
  const storageState = await signedInOnce(playwright, baseURL ?? "", TREASURER_PHONE);
  const page = await (await browser.newContext({ storageState })).newPage();
  const { id } = await carrierNamed(page, NORTH);
  await page.goto(`/carriers/${id}/account`);
  await page.getByRole("radio", { name: /نقداً/ }).check();
  await shot(page, "carrier-settle", true);
  await page.getByRole("button", { name: /^استلمت/ }).click();
  await expect(page.getByText("التسويات السابقة")).toBeVisible();
  await expect(page.getByText("الحساب متساوٍ")).toBeVisible();
  await shot(page, "carrier-settled", true);
});
