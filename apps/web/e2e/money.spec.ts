import { type CashClosing, type DeskRow, notesOf } from "@dahab/shared";
import { type Browser, expect, type Page, type PlaywrightWorkerArgs, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shot, shotAll, signedIn, storeShipment } from "./helpers.ts";

test.use({ storageState: CASHIER.session });

const NAJAF = 7;

/** شاشة زميل بجانب شاشة المحاسب */
async function openAs(browser: Browser, storageState: string, path: string): Promise<Page> {
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

async function writeNotes(page: Page, amount: number): Promise<void> {
  for (const [note, count] of Object.entries(notesOf(amount))) {
    const name = `عدد فئة ${Number(note).toLocaleString("en")}`;
    await page.getByLabel(name, { exact: true }).fill(String(count));
  }
}

/** لهذا العدّ مندوب بشحنة واحدة. لا نغلق يوم مندوب الشريك أو نغيّر مبالغ تجار التجربة. */
async function waitingCourier(
  cashier: Page,
  manager: Page,
  playwright: PlaywrightWorkerArgs["playwright"],
): Promise<DeskRow> {
  const headers = { origin: new URL(manager.url()).origin };
  const post = async (path: string, data: object) => {
    const response = await manager.request.post(`/api${path}`, { headers, data });
    expect(response.ok(), response.ok() ? path : `${path}: ${await response.text()}`).toBe(true);
    return response;
  };
  const phone = `0773${String(Date.now()).slice(-7)}`;
  const hired = await post("/users", {
    fullName: "مندوب تجربة العد",
    phone,
    scope: "branch",
    branchId: NAJAF,
    stationId: null,
    regionId: null,
    role: "courier",
  });
  const {
    user: { id: courierId },
    temporaryPassword,
  }: { user: { id: string }; temporaryPassword: string } = await hired.json();
  const number = await storeShipment(manager);
  const path = `/api/shipments/${number}/operations`;
  await post(`/shipments/${number}/operations`, {
    requestId: crypto.randomUUID(),
    operation: "go_out",
    courierId,
  });
  // تأكيد العهدة والتسليم من حساب مندوب الاختبار وحده.
  const storageState = await signedIn(playwright, headers.origin, {
    phone,
    password: temporaryPassword,
  });
  const courier = await playwright.request.newContext({
    baseURL: headers.origin,
    extraHTTPHeaders: headers,
    storageState,
  });
  try {
    const accepted = await courier.post(`/api/couriers/${courierId}/day/accept`, {
      data: { count: 1, amount: 45_000 },
    });
    expect(accepted.ok(), await accepted.text()).toBe(true);
    const delivered = await courier.post(path, {
      data: { requestId: crypto.randomUUID(), operation: "deliver" },
    });
    expect(delivered.ok(), await delivered.text()).toBe(true);
  } finally {
    await courier.dispose();
  }
  await post(`/couriers/${courierId}/day/close`, { note: null, kept: 0 });
  const desk: DeskRow[] = await (
    await cashier.request.get(`/api/cash-desk?branchId=${NAJAF}`)
  ).json();
  const row = desk.find((item) => item.courierId === courierId);
  if (!row) throw new Error("لم يظهر مندوب تجربة العد في صندوق الفرع");
  expect(row.state).toBe("waiting");
  return row;
}

test("المحاسب يعدّ قبل أن يرى المطلوب، والفرق يُحسم بحضور المدير", async ({
  page,
  browser,
  playwright,
}) => {
  const manager = await openAs(browser, MANAGER.session, "/");
  const { courierId, courierName } = await waitingCourier(page, manager, playwright);
  await page.goto(`/cash?courierId=${courierId}`);
  await expect(page.getByRole("heading", { level: 2, name: courierName })).toBeVisible();
  await expect(page.getByText("المطلوب منه")).toHaveCount(0);
  await writeNotes(page, 10_000);
  await shot(page, "cash-count");
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(page.getByText("المطلوب منه")).toBeVisible();
  await expect(page.getByRole("status").getByText("ناقص")).toBeVisible();
  await shot(page, "cash-difference");

  // العدّ الثاني ينقص 5,000 عن المطلوب
  const desk: DeskRow[] = await (await page.request.get(`/api/cash-desk?branchId=${NAJAF}`)).json();
  const id = desk.find((row) => row.courierId === courierId)?.closingId;
  const closing: CashClosing = await (await page.request.get(`/api/cash-closings/${id}`)).json();
  await page.getByRole("button", { name: "عدّ مرة ثانية" }).click();
  await writeNotes(page, closing.expected - 5000);
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(page.getByRole("status").getByText("5,000")).toBeVisible();

  await manager.goto(`/cash?courierId=${courierId}`);
  await manager.getByRole("button", { name: "استلمه بحضوري" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("لماذا لم تنتظروا جوابه؟").fill("هاتفه مطفأ");
  await dialog.getByRole("button", { name: "استلمه" }).click();
  await expect(manager.getByText(/فُتحت قضية بالفرق/)).toBeVisible();
  await shot(manager, "cash-closed");
});

test("طلب من تطبيق التاجر: يعرف الفرع من طلبه، ويوافق عليه المدير أولاً", async ({ browser }) => {
  const manager = await openAs(browser, MANAGER.session, "/payouts?view=approve");
  await manager.getByRole("button", { name: /أزياء ليان النجف/ }).click();
  await expect(manager.getByText("طلبها من التطبيق")).toBeVisible();
  await expect(manager.getByText(/^رنا سالم/)).toBeVisible();
  await shot(manager, "payout-from-app");
  await manager.getByRole("button", { name: /^وافق على دفع/ }).click();
  // فوق حد الفرع، فيبقى لها الإقليم أو الإدارة
  await expect(manager.getByText("وافق أولاً")).toBeVisible();
});

test("دفعة التاجر: يوافق المدير، ثم يسلّمها المحاسب باسم من استلم", async ({ page, browser }) => {
  await page.goto("/payouts");
  await page.getByRole("button", { name: "دفعة جديدة" }).click();
  await shot(page, "payout-new");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /شحنة/ }).first().click();
  await dialog.getByLabel("المبلغ").fill("100000");
  await dialog.getByRole("button", { name: "جهّز الدفعة" }).click();
  await page.waitForURL(/id=\d+/);
  const id = new URL(page.url()).searchParams.get("id");

  const manager = await openAs(browser, MANAGER.session, `/payouts?view=approve&id=${id}`);
  await manager.getByRole("button", { name: /^وافق على دفع/ }).click();
  await expect(manager.getByRole("button", { name: /^وافق على دفع/ })).toHaveCount(0);

  await page.goto(`/payouts?view=hand&id=${id}`);
  await page.getByRole("button", { name: /^سلّمت/ }).click();
  await page.getByRole("dialog").getByLabel("من استلم المبلغ؟").fill("سيف كاظم");
  await page.getByRole("dialog").getByRole("button", { name: "سلّمتها" }).click();
  await page.goto(`/payouts?view=done&id=${id}`);
  await expect(page.getByText("سيف كاظم")).toBeVisible();
  await shot(page, "payout-paid");
});

test("التوريد ينتظر شاهديه، وإذا تحرك الصندوق بعد العدّ لا يخرج حتى يُعدّ من جديد", async ({
  page,
  browser,
}) => {
  await page.goto("/remit");
  await expect(page.getByText("ننتظر تأكيده")).toBeVisible();
  await expect(page.getByRole("button", { name: /^أرسل/ })).toHaveCount(0);

  const manager = await openAs(browser, MANAGER.session, "/remit");
  await manager.getByRole("button", { name: /^أشهد/ }).click();
  await expect(manager.getByText("ننتظر تأكيده")).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: /^أرسل/ }).click();
  // نقد المندوب والدفعة قبله حرّكا الصندوق، فلا يخرج العدد القديم ولا يبقى زر يرفض كل مرة
  await expect(page.getByText(/تحرك صندوقك بعد العدّ/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^أرسل/ })).toHaveCount(0);
  await shot(page, "remit-moved");
  await page.getByRole("button", { name: "عدّ مرة ثانية" }).click();
  await expect(page.getByText(/^عدّ ما سترسله/)).toBeVisible();
});

test("صندوق الغائب يعدّه المدير، ويشهد عليه غيره من حسابه", async ({ browser }) => {
  const manager = await openAs(browser, MANAGER.session, "/branch-days");
  await manager.getByRole("button", { name: "صاحبه غائب" }).first().click();
  await writeNotes(manager, 260_000);
  await shot(manager, "absent-box-count");
  await manager.getByRole("dialog").getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(manager.getByText("عُدّ وينتظر شاهداً")).toBeVisible();

  const witness = await openAs(browser, ADMIN.session, "/box");
  await expect(witness.getByText(/عُدّ في غيابه وينتظر شهادتك/)).toBeVisible();
  await shot(witness, "absent-box-witness");
  await witness.getByRole("button", { name: "أشهد على العدّ" }).click();
  const dialog = witness.getByRole("dialog");
  await dialog.getByLabel("ماذا رأيت، ولماذا غاب صاحبه؟").fill("في المستشفى، وعُدّ أمامي");
  await dialog.getByRole("button", { name: "أشهد" }).click();
  await expect(witness.getByText(/وينتظر شهادتك/)).toHaveCount(0);
});

/** أقل مما في الدفتر، فيثبّت نقصه */
async function countWithShortage(page: Page, amount: number): Promise<void> {
  await page.getByRole("button", { name: "اجرد صندوقي" }).click();
  await writeNotes(page, amount);
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
  await page.getByRole("button", { name: "ثبّت الفرق" }).click();
  await page.getByRole("dialog").getByLabel("ماذا تعرف عنه؟").fill("راجعت الدفتر ولم أجد السبب");
  await page.getByRole("dialog").getByRole("button", { name: "ثبّته" }).click();
  await expect(page.getByText(/فُتحت به القضية \d+/)).toBeVisible();
}

test("المحاسب يجرد صندوقه، والنقص يُثبّت باسمه", async ({ page }) => {
  await page.goto("/box");
  await countWithShortage(page, 250_000);
  await shot(page, "box-difference");
});

test("جرد خطأ: صاحبه يتراجع في ثوانيه، وبعدها يلغيه المدير بسبب", async ({ page, browser }) => {
  await page.goto("/box");
  await countWithShortage(page, 200_000);
  await shotAll(page, "box-undo");
  await page.getByRole("button", { name: "تراجع" }).click();
  await expect(page.getByText(/^ألغاه/)).toBeVisible();
  // يعود آخر جرد ثبت قبله
  await expect(page.getByText(/^آخر جرد،/)).toBeVisible();

  await countWithShortage(page, 200_000);
  const manager = await openAs(browser, MANAGER.session, "/box");
  await manager.getByRole("button", { name: "ألغِ الجرد" }).first().click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("ما الخطأ فيه؟").fill("نسي رزمة في الدرج");
  await shotAll(manager, "box-undo-reason");
  await dialog.getByRole("button", { name: "ألغِ الجرد" }).click();
  await expect(manager.getByText(/^ألغاه.*نسي رزمة في الدرج/)).toBeVisible();
  await expect(manager.getByText("ملغى", { exact: true })).toHaveCount(2);
  await shotAll(manager, "box-undone");
});
