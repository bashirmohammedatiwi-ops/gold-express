/**
 * من يعمل عند التاجر غير صاحبه: موظفوه يعملون على طلب واحد كل من مكانه، ومبرمجه من موقعه.
 * راجع docs/people.md
 */
import type { ApiShipment, OwnShipmentList, Team } from "@dahab/shared";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { shotAll } from "../helpers.ts";
import { ACCOUNTANT, OWNER, openSection, own, ownMake, PACKING, signIn } from "./merchant.ts";

const ENTRY_PHONE = "07700000022";
const SERVICE_PHONE = "07700000025";

const open = async (browser: Browser, storageState?: string): Promise<Page> =>
  (await browser.newContext(storageState ? { storageState } : {})).newPage();

test("فريق التاجر: يُكتب الطلب، ثم يُطبع ويُجهّز، ثم يُسأل عنه، ويُقرأ ماله، وكل واحد من حسابه", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const phone = `0771${String(Date.now()).slice(-7)}`;

  // إدخال الطلبات: يفتح على الطلب الجديد
  const entry = await open(browser);
  await signIn(entry, ENTRY_PHONE);
  await entry.getByRole("link", { name: "طلب جديد" }).first().click();
  await entry.getByLabel("هاتف الزبون").fill(phone);
  await entry.getByLabel("اسم الزبون").fill("سجى كريم");
  await entry.getByLabel("المحافظة").selectOption("najaf");
  await entry.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await entry.getByLabel("أقرب نقطة دالة").fill("قرب المدرسة");
  await entry.getByLabel("كم يدفع الزبون؟").fill("45000");
  await entry.getByRole("button", { name: "احفظ الطلب" }).click();
  await entry.waitForURL(/saved=/);
  const number = new URL(entry.url()).searchParams.get("saved") ?? "";

  // التجهيز: يطبع ملصقه، ويجده فيما يأخذه المندوب
  const packing = await open(browser, PACKING.session);
  await packing.goto(`/orders/${number}`);
  await packing.getByRole("button", { name: "اطبع الملصق" }).click();
  const dialog = packing.getByRole("dialog");
  await dialog.getByRole("link", { name: "افتح الملصق واطبعه" }).click();
  await dialog.getByRole("button", { name: "نعم، طُبع" }).click();
  await expect(packing.getByRole("button", { name: "اطبع ثانية" })).toBeVisible();
  await openSection(packing, "للمندوب");
  await expect(packing.getByRole("heading", { level: 1, name: "للمندوب" })).toBeVisible();

  // خدمة الزبائن في متجره الثاني: اتصل زبون، فيجده بهاتفه، ويكتب لنا عما لا يعرفه
  // يوقفه اختبار الدعم في مشروع الموظفين. يعيده صاحبه لهذه المهمة فقط.
  const owner = await open(browser, OWNER.session);
  await owner.goto("/team");
  const team = await own<Team>(owner, "/team");
  const worker = team.members.find((member) => member.phone === SERVICE_PHONE);
  if (!worker) throw new Error("موظف خدمة الزبائن غير موجود ضمن فريق التاجر");
  expect(worker.job).toBe("customer_service");
  const stopped = worker.state === "stopped";
  if (stopped) await ownMake(owner, `/team/${worker.id}/resume`, {});
  try {
    const service = await open(browser);
    await signIn(service, SERVICE_PHONE);
    const { items } = await own<OwnShipmentList>(service, "/shipments");
    const [asked] = items;
    if (!asked) throw new Error("no order in the second store");
    await openSection(service, "الطلبات");
    await service.getByLabel("اسم الزبون أو هاتفه أو رقم الطلب").fill(asked.recipientPhone);
    await service
      .getByRole("link", { name: asked.recipientName ?? asked.number })
      .first()
      .click();
    await expect(service.getByRole("list", { name: "طريق الطلب" })).toBeVisible();
    // طلب المتجر الأول ليس له، ولو عرف رقمه
    await service.goto(`/orders/${number}`);
    await expect(service.getByRole("list", { name: "طريق الطلب" })).toHaveCount(0);
    await expect(service.getByText(phone)).toHaveCount(0);
    await openSection(service, "المساعدة");
    await service.getByRole("button", { name: "اكتب لنا" }).click();
    const asking = service.getByRole("dialog");
    await asking.getByRole("radio").first().check();
    await asking.getByLabel("اكتب ما تريد").fill("هل توصلون يوم الجمعة إلى حي السلام؟");
    await asking.getByRole("button", { name: "أرسل" }).click();
    await service.waitForURL(/\/help\/\d+$/);
    await expect(service.getByText("هل توصلون يوم الجمعة إلى حي السلام؟")).toBeVisible();
    await shotAll(service, "people-service");
  } finally {
    if (stopped) await ownMake(owner, `/team/${worker.id}/stop`, {});
    await owner.context().close();
  }

  // المحاسب: يقرأ مال المتجر، ولا يضيف طلباً
  const accountant = await open(browser, ACCOUNTANT.session);
  await accountant.goto("/");
  await openSection(accountant, "المال");
  await expect(accountant.getByRole("heading", { level: 1, name: "المال" })).toBeVisible();
  await expect(accountant.getByRole("link", { name: "طلب جديد" })).toHaveCount(0);
  await shotAll(accountant, "people-merchant-accountant");
});

test("مبرمج التاجر: بمفتاح التجربة ودليلنا يرسل طلباً من موقعه، ويتابعه حتى يُسلَّم", async ({
  browser,
  request,
  baseURL,
}) => {
  // دليله وعنوان ربطه على موقع الشركة، لا على بوابة التاجر
  const site = (baseURL ?? "").replace("portal.", "");
  // المفتاح يعطيه له صاحب الحساب، ويُرى مرة واحدة
  const owner = await open(browser, OWNER.session);
  await owner.goto("/link/new");
  await owner.getByLabel("اسمه").fill("موقع المبرمج");
  await owner.getByRole("button", { name: "أنشئ المفتاح" }).click();
  const shown = (await owner.getByText(/dahab_test_/).textContent()) ?? "";
  const secret = /dahab_test_\S+/.exec(shown)?.[0] ?? "";

  // وهو يفتح الدليل بلا دخول، ويأخذ مثاله الأول كما هو
  const page = await open(browser);
  await page.goto(`${site}/developers`);
  await expect(page.getByRole("region", { name: "أول شحنة" })).toContainText("/v1/shipments");

  const headers = { authorization: `Bearer ${secret}` };
  // للحساب متجران، فيسأل عنهما أولاً ليقول من أيهما يخرج الطلب
  const stores = await (await request.get(`${site}/v1/stores`, { headers })).json();
  const reference = `SITE-${Date.now()}`;
  const sent = await request.post(`${site}/v1/shipments`, {
    headers,
    data: {
      ...{ reference, phone: "07701239876", province: "النجف", cod_amount: 45_000 },
      ...{ address: "حي السلام، قرب المدرسة", store_id: stores.items[0].id },
    },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  const made: ApiShipment = await sent.json();
  expect(made).toMatchObject({ reference, status: "new", cod_amount: 45_000 });

  for (const step of ["picked_up", "arrived", "out_for_delivery", "delivered"]) {
    const moved = await request.post(`${site}/v1/test/shipments/${made.number}/move`, {
      ...{ headers, data: { step } },
    });
    expect(moved.ok(), await moved.text()).toBe(true);
  }
  const after: ApiShipment = await (
    await request.get(`${site}/v1/shipments/${made.number}`, { headers })
  ).json();
  expect(after.status).toBe("delivered");
  // نقل موقعه إلى المفتاح الحقيقي لا يحتاج كوداً جديداً، والتجربة لا تدخل طلبات المتجر
  const { items } = await own<OwnShipmentList>(owner, `/shipments?q=${reference}`);
  expect(items).toEqual([]);
});
