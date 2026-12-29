import {
  type APIResponse,
  type Browser,
  expect,
  type Page,
  type Response,
  test,
} from "@playwright/test";
import { ADMIN, shot, signedIn, signedInOnce } from "./helpers.ts";

/** فرع كوفة وهمي ينتقل من النظام القديم. الأسماء والأرقام كلها مخترعة */
const BRANCH = "فرع الكوفة";
const TREASURER_PHONE = "07700000008";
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

const downloaded = async (page: Page, button: string): Promise<string> => {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button }).click(),
  ]);
  return file.suggestedFilename();
};

/** ما أُنشئ، أو سبب رفضه */
async function madeBy(response: Response | APIResponse) {
  if (!response.ok()) throw new Error(`${response.url()}: ${await response.text()}`);
  return response.json();
}

/** يبقون مفتوحين من ليلة النقل إلى ما بعدها */
interface Night {
  branchId: number;
  admin: Page;
  accountant: Page;
  manager: Page;
}
/** نقد النظامين في فرع واحد، فلا يكتمل العدّ بلا جواب عن القديم */
async function countBesideOld(page: Page) {
  await page.goto("/box");
  await page.getByRole("button", { name: "اجرد صندوقي" }).click();
  await page.getByLabel("عدد فئة 1,000", { exact: true }).fill("0");
  const save = page.getByRole("button", { name: "ثبّت العدّ" });
  await expect(save).toBeDisabled();
  await page.getByLabel("نعم، عُدّ معه").check();
  await save.click();
  await expect(page.getByText("اكتب اسم من حضر عدّه")).toBeVisible();
  await page.getByLabel("من حضر عدّه").fill("أحمد كاظم");
  await shot(page, "box-beside-old");
  await save.click();
  await expect(save).toHaveCount(0);
  await page.goto("/openings");
}

let night: Night;
test.describe.configure({ mode: "serial" });

test("ليلة نقل فرع من فتحه حتى موافقة الإدارة", async ({ browser, playwright, baseURL }) => {
  test.setTimeout(180_000);
  const origin = baseURL ?? "";
  const admin = await openAs(browser, ADMIN.session, "/branches");
  await admin.getByRole("link", { name: "فرع جديد" }).click();
  await admin.getByLabel("اسم الفرع", { exact: true }).fill(BRANCH);
  await admin.getByLabel("الرمز").fill("KUF");
  await admin.getByLabel("المحافظة").selectOption("najaf");
  await admin.getByRole("radio", { name: /^يستلم ويسلّم فقط/ }).check();
  await shot(admin, "opening-branch-new");
  const created = admin.waitForResponse((r) => r.request().method() === "POST");
  await admin.getByRole("button", { name: "فتح الفرع" }).click();
  const { id: branchId } = await madeBy(await created);

  const hire = async (role: string, fullName: string, phone: string) => {
    const response = await admin.request.post("/api/users", {
      data: { role, fullName, phone, scope: "branch", regionId: null, branchId, stationId: null },
      headers: { origin },
    });
    const { temporaryPassword } = await madeBy(response);
    return signedIn(playwright, origin, { phone, password: temporaryPassword });
  };
  const accountant = await openAs(
    browser,
    await hire("accountant", "رنا محسن الكوفي", "07711000001"),
    "/openings",
  );
  await countBesideOld(accountant);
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
  await expect(files.getByText("تاجر واحد في الملف بلا حساب عندنا")).toBeVisible();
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
  await expect(files.getByText("سطران من old.csv")).toBeVisible();
  await files.getByLabel("ملف ما للتاجر وما عليه").setInputFiles(file(MERCHANTS, "1042,ليان,,,"));
  await expect(files.getByRole("alert")).toBeVisible();
  await files.scrollIntoViewIfNeeded();
  await shot(accountant, "opening-wrong-file");
  await files
    .getByLabel("ملف ما للتاجر وما عليه")
    .setInputFiles(file(DUES, "1042,J-0,,15/12/2026,205000,5000,200000,"));
  await expect(files.getByText("سطر واحد من old.csv")).toHaveCount(2);

  // كشف لكل تاجر يراجعه قبل الليلة
  expect(await downloaded(accountant, "نزّل كشوف التجار")).toBe(`كشوف تجار ${BRANCH}.pdf`);
  await shot(accountant, "opening-files", true);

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
  // ملصقا القطعتين المعروفتين بضغطة، ثم ينتظر الزر ما يُمسح بعدهما
  const labels = store.getByRole("link", { name: "اطبع ملصقاتها (2)" });
  await shot(store, "opening-labels");
  const pdf = await store.request.get((await labels.getAttribute("href")) ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await labels.click();
  await expect(labels).toHaveCount(0);
  await store.getByRole("button", { name: "إنهاء" }).click();

  // صندوق المحاسب: يعدّه، ويشهد المخزن، والإدارة تكتب رقم الدفتر دون أن ترى العدّ
  await accountant.getByRole("button", { name: "اكتب ما عددته" }).click();
  await fill(accountant, "ما عددته، د.ع", "300000", "احفظ عدّي");
  const treasurer = await openAs(
    browser,
    await signedInOnce(playwright, origin, TREASURER_PHONE),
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
  const merchants = figures.getByRole("group", { name: /^ما لتجار الفرع/ });
  await merchants.getByLabel("لمن المبلغ؟").selectOption({ label: "للتجار عندنا" });
  await merchants.getByLabel("المبلغ، د.ع").fill("200000");
  const held = figures.getByRole("group", { name: /^مال تجار الفرع الموجود/ });
  await held.getByLabel("لمن المبلغ؟").selectOption({ label: "للإدارة عند الفرع" });
  await held.getByLabel("المبلغ، د.ع").fill("90000");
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
  await admin.evaluate(() => localStorage.setItem("theme", "dark"));
  await admin.reload();
  await expect(admin.getByText("7 من 7")).toBeVisible();
  await shot(admin, "opening-approve-night", true);
  await admin.evaluate(() => localStorage.setItem("theme", "light"));
  await admin.reload();
  await admin.getByRole("button", { name: /^وافق، وينقل/ }).click();
  await admin.getByRole("button", { name: "أوافق" }).click();
  await expect(admin.getByText(`انتقل ${BRANCH} إلى النظام الجديد`)).toBeVisible();
  await shot(admin, "opening-done");

  // بعده تختفي شاشة النقل من قائمة الفرع
  await store.goto("/store");
  await expect(store.getByRole("link", { name: "نقل الفرع" })).toHaveCount(0);
  night = { branchId, admin, accountant, manager };
});

test("ما بعد النقل: ورقة التاجر، وتصحيح رصيده، وشحنة ليست في الملف", async () => {
  const { admin, accountant, manager, branchId } = night;
  for (const page of [accountant, manager]) await page.goto("/old-balances");
  const statements = panel(accountant, "كشوف التجار");
  const picture = await manager.screenshot();
  // كل ورقة لها صورتها
  const photoOf = (paper: string) => ({
    ...{ name: "p.png", mimeType: "image/png" },
    buffer: Buffer.concat([picture, Buffer.from(paper)]),
  });
  const photo = photoOf("331");
  await statements.getByRole("button", { name: "وقّع على ورقة" }).click();
  await accountant.getByRole("dialog").getByLabel("رقم الورقة").fill("331");
  await accountant.getByRole("dialog").getByRole("button", { name: "احفظ الورقة" }).click();
  await expect(accountant.getByText("أرفق صورة الورقة")).toBeVisible();
  await accountant.getByLabel("صورة الورقة", { exact: true }).setInputFiles(photo);
  await accountant.getByRole("dialog").getByRole("button", { name: "احفظ الورقة" }).click();
  await expect(accountant.getByRole("dialog").getByRole("alert")).toContainText("رفعت ملفات");
  await accountant.keyboard.press("Escape");
  await accountant.getByRole("button", { name: "أغلق بلا حفظ" }).click();
  expect(await downloaded(manager, "كشف متجر ليان للتوقيع")).toBe("كشف متجر ليان.pdf");
  await shot(manager, "old-balance-papers", true);
  await manager.getByRole("button", { name: "وقّع على ورقة" }).click();
  await manager.getByLabel("صورة الورقة", { exact: true }).setInputFiles(photo);
  await expect(manager.getByRole("img", { name: "الورقة التي اخترتها" })).toBeVisible();
  await manager.getByRole("dialog").getByLabel("رقم الورقة").fill("331");
  await shot(manager, "old-balance-signed-paper");
  await manager.getByRole("dialog").getByRole("button", { name: "احفظ الورقة" }).click();
  await expect(manager.getByText("لا أحد هنا.")).toBeVisible();
  await manager.getByLabel("كشوف التجار").selectOption("");
  await manager.getByRole("button", { name: "صورة ورقة متجر ليان" }).click();
  const kept = manager.getByRole("img", { name: "ورقة متجر ليان" });
  await expect(kept).toHaveJSProperty("complete", true);
  expect(await kept.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await manager.keyboard.press("Escape");

  const chooseMerchant = async () => {
    await accountant.getByRole("dialog").getByLabel("التاجر", { exact: true }).fill("متجر ليان");
    await accountant.getByRole("button", { name: /^متجر ليان/ }).click();
  };
  await accountant.getByRole("button", { name: "صحّح رصيد تاجر" }).click();
  await chooseMerchant();
  await accountant.getByLabel("ماذا يتغير؟").selectOption("true");
  await accountant.getByLabel("المبلغ، د.ع").fill("20000");
  await accountant.getByLabel("السبب").fill("سطر كُتب مرتين في الملف");
  await shot(accountant, "old-balance-correction");
  await accountant.getByRole("button", { name: "أرسله للموافقة" }).click();
  await expect(accountant.getByRole("dialog")).toHaveCount(0);

  await accountant.getByRole("button", { name: "شحنة ليست في الملف" }).click();
  await chooseMerchant();
  const parcelForm = accountant.getByRole("dialog");
  await parcelForm.getByLabel("الرقم القديم على ملصقها").fill("J-9");
  await parcelForm.getByLabel("هاتف الزبون").fill("07701234568");
  await parcelForm.getByLabel("المحافظة").selectOption("najaf");
  await parcelForm.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await parcelForm.getByLabel("العنوان وأقرب نقطة دالة").fill("خلف الجامع");
  await parcelForm.getByLabel("مبلغها، د.ع").fill("40000");
  await parcelForm.getByLabel(/أجرتها/).fill("5000");
  await parcelForm.getByLabel("هل دُفع ثمنها للتاجر؟").selectOption("no");
  await parcelForm.getByLabel("من أين عرفت هذا؟").fill("دفتر الفرع القديم، صفحة 12");
  await shot(accountant, "old-balance-parcel");
  await accountant.getByRole("button", { name: "أرسلها للموافقة" }).click();
  await expect(accountant.getByRole("dialog")).toHaveCount(0);

  // وقّع التاجر على الاثنين في الفرع، والمدير يسجّل ورقتيه
  await manager.reload();
  const waiting = panel(manager, "التصحيحات والإضافات").getByRole("button", {
    name: "وقّع على ورقة",
  });
  for (const [left, paper] of [
    [1, "90"],
    [0, "91"],
  ] as const) {
    await waiting.first().click();
    await manager.getByLabel("صورة الورقة", { exact: true }).setInputFiles(photoOf(paper));
    await fill(manager, "رقم الورقة", paper, "احفظ الورقة");
    await expect(waiting).toHaveCount(left);
  }

  await admin.goto(`/old-balances?branchId=${branchId}`);
  for (const page of [manager, admin]) {
    await page.reload();
    const approve = page.getByRole("button", { name: "أوافق" });
    await expect(approve).toHaveCount(2);
    if (page === manager) await shot(page, "old-balance-manager", true);
    await approve.first().click();
    await expect(approve).toHaveCount(1);
    await approve.click();
    await expect(approve).toHaveCount(0);
  }
  await admin.getByLabel("كشوف التجار").selectOption("");
  await shot(admin, "old-balance-office", true);
  await accountant.goto("/shipments?q=J-9");
  await expect(accountant.getByText("متجر ليان").first()).toBeVisible();
});

test("الملف يقول سُلّمت وهي في المخزن: يقررها من لم يوافق على النقل", async ({
  browser,
  playwright,
  baseURL,
}) => {
  const { admin, branchId } = night;
  const origin = baseURL ?? "";
  await admin.goto(`/cases?branchId=${branchId}`);
  await admin
    .getByRole("link", { name: /الملف القديم يقول سُلّمت/ })
    .first()
    .click();
  await expect(admin.getByText("وافقت على هذه الدفعة")).toBeVisible();
  await shot(admin, "old-balance-case-refused", true);

  const response = await admin.request.post("/api/users", {
    data: {
      ...{ role: "hq_admin", fullName: "سعاد كريم الربيعي", phone: "07711000004" },
      ...{ scope: "company", regionId: null, branchId: null, stationId: null },
    },
    headers: { origin },
  });
  const { temporaryPassword: password } = await response.json();
  const session = await signedIn(playwright, origin, { phone: "07711000004", password });
  const decider = await openAs(browser, session, admin.url());
  await shot(decider, "old-balance-case", true);
  await decider.getByRole("button", { name: "لم تُسلّم، تدخل المخزن" }).click();
  const dialog = decider.getByRole("dialog");
  await dialog.getByLabel("صندوق من فيه نقدها؟").selectOption({ label: "رنا محسن الكوفي" });
  await dialog.getByLabel("هاتف الزبون").fill("07701234569");
  await dialog.getByLabel("المحافظة").selectOption("najaf");
  await dialog.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await dialog.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب الجسر");
  await shot(decider, "old-balance-decision");
  await fill(decider, "السبب", "وُجدت في رف المعزول", "أدخلها المخزن");
  await expect(decider.getByText("لم تُسلَّم، ودخلت المخزن")).toBeVisible();
  await shot(decider, "old-balance-decided", true);
});
