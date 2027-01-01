import type { Area, CourierRow, ReturnCounts, ScanResult } from "@dahab/shared";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { resetRequestCounts } from "../../api/test/e2e-database.ts";
import { createShipment, MANAGER, shot, shotAll, signedInOnce } from "./helpers.ts";

test.beforeAll(resetRequestCounts);

/** عمليات فرع بغداد في بيانات التجربة */
const BAGHDAD_STORE_PHONE = "07791000012";
test.use({ storageState: MANAGER.session });

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(`/api${path}`);
  expect(response.ok(), path).toBe(true);
  return response.json();
}
const branchOf = async (page: Page): Promise<number> =>
  (await read<{ user: { branchId: number } }>(page, "/auth/me")).user.branchId;

/** يفتح عمل مسح بلا شاشته */
async function openWork(page: Page, body: object): Promise<number> {
  const response = await page.request.post("/api/scan-sessions", {
    headers: { origin: test.info().project.use.baseURL ?? "" },
    data: { branchId: await branchOf(page), ...body },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).id;
}
async function send(page: Page, session: number, code: string): Promise<void> {
  const response = await page.request.post(`/api/scan-sessions/${session}/scans`, {
    headers: { origin: test.info().project.use.baseURL ?? "" },
    data: { requestId: crypto.randomUUID(), code },
  });
  expect(response.ok(), await response.text()).toBe(true);
}
/** جهاز المسح يكتب الرقم بسرعة ثم Enter */
async function scan(page: Page, code: string): Promise<void> {
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
}

test("الراجع: كل عدد يفتح قائمته، والخطوة التالية بزر واحد", async ({ page }) => {
  const counts = await read<ReturnCounts>(page, `/return-counts?branchId=${await branchOf(page)}`);
  await page.goto("/returns");
  const lists = page.getByRole("navigation", { name: "قوائم الراجع" });
  await expect(lists.getByRole("link")).toHaveCount(5);
  const all = lists.getByRole("link", { name: "كل الراجع في المخزن" });
  await expect(all).toContainText(String(counts.in_store));
  await expect(all).toHaveAttribute("aria-current", "page");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shot(page, "ware-returns", true);

  for (const name of ["رواجع فروع في المخزن", "جاهز لتسليم الفروع", "استلام من الفروع"]) {
    await lists.getByRole("link", { name }).click();
    await expect(lists.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
  await lists.getByRole("link", { name: "لم يُسلَّم للتاجر بعد" }).click();
  await expect(page).toHaveURL(/list=to_merchants/);
  await expect(lists.getByRole("link", { name: "لم يُسلَّم للتاجر بعد" })).toContainText(
    counts.to_merchants.toLocaleString("en"),
  );
  // جزئي وحده، ثم تاجر واحد: القائمة والزر له
  await page.getByLabel("النوع").selectOption("part");
  await expect(page).toHaveURL(/size=part/);
  await page.getByLabel("النوع").selectOption("");
  await page.getByLabel("لمن يذهب").selectOption({ index: 1 });
  await expect(page).toHaveURL(/merchantId=\d+/);
  await shot(page, "ware-returns-merchant", true);
  await page.getByRole("button", { name: "ابدأ المسح" }).click();
  await expect(page.getByRole("heading", { name: /تسليم الراجع للتاجر/ })).toBeVisible();
});

test("شاشة المراقبة: تظهر المسحة وحدها، ويُكتم الصوت، ويُقال انقطاع الاتصال", async ({
  page,
  context,
}) => {
  const parcel = await createShipment(page);
  const session = await openWork(page, { kind: "receive" });
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1920, height: 1080 });
  await screen.goto("/scans/live");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText("المسح الآن");

  await send(page, session, "888777666");
  const lost = screen.getByRole("status").filter({ hasText: "انقطع الاتصال" });
  const latest = screen.getByRole("main").getByRole("status");
  await expect(latest).toContainText("888777666");
  await expect(latest).toContainText("رُفضت");
  await send(page, session, parcel);
  await expect(latest).toContainText("قُبلت");
  await shot(screen, "ware-live-accepted");
  await send(page, session, parcel);
  await expect(latest).toContainText("مُسحت مرتين");
  await send(page, session, "888777555");
  await expect(latest).toContainText("888777555");
  await shot(screen, "ware-live");

  const sound = screen.getByRole("button", { name: /الصوت/ });
  // المتصفح يمنع الصوت حتى أول ضغطة، فهي تشغّله، والتالية تكتمه
  await expect(sound).toHaveText(/شغّل الصوت|الصوت يعمل/);
  if ((await sound.getAttribute("aria-pressed")) === "false") await sound.click();
  await expect(sound).toHaveText("الصوت يعمل");
  await sound.click();
  await expect(sound).toHaveText("الصوت مكتوم");
  await screen.reload();
  await expect(sound).toHaveText("الصوت مكتوم");

  await screen.route("**/api/scans?*", (route) => route.abort());
  await expect(lost).toBeVisible();
  await expect(latest).toContainText("888777555");
  await screen.unroute("**/api/scans?*");
  await expect(lost).toBeHidden();
  await screen.setViewportSize({ width: 360, height: 780 });
  await shot(screen, "ware-live-phone", true);
});

test("أسباب الرفض: كل سبب وكل عدد يفتح مسحاته", async ({ page }) => {
  const session = await openWork(page, { kind: "receive" });
  for (let i = 0; i < 3; i++) await send(page, session, "777000111");
  await page.goto("/scans");
  await page.getByRole("link", { name: "أسباب رفض المسح" }).click();
  await expect(page.getByText("من المسحات نجحت")).toBeVisible();
  await page.getByRole("link", { name: /هذه ليست من شحنات هذا النظام/ }).click();
  await expect(page).toHaveURL(/reason=unknown_code/);
  const list = page.locator("#list");
  await expect(list.getByRole("heading")).toContainText("رُفضت: هذه ليست");
  await expect(list).toContainText("777000111");
  await shot(page, "ware-refusals", true);
  for (const [look, width, theme] of [
    ["phone", 360, "light"],
    ["night", 1280, "dark"],
  ] as const) {
    await page.evaluate((value) => localStorage.setItem("theme", value), theme);
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    await expect(list).toContainText("777000111");
    await shot(page, `ware-refusals-${look}`, true);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("link", { name: /777000111.*مرات الرفض/ }).click();
  await expect(page).toHaveURL(/code=777000111/);
  await expect(page).not.toHaveURL(/reason=/);
  await expect(list.getByRole("heading")).toContainText("777000111");
  await expect(list.locator("tbody").getByText("777000111", { exact: true }).nth(2)).toBeVisible();
  await page.getByRole("link", { name: /^قُبلت/ }).click();
  await expect(page).not.toHaveURL(/code=/);
  await expect(list.getByRole("heading")).toHaveText("قُبلت");
  await page.getByRole("button", { name: "30 يوماً" }).click();
  await expect(page).toHaveURL(/from=today-29/);
});

/** مخزن فرع بغداد يرسل رحلتين إلى فرعنا: في الأولى شحنتان وفي الثانية واحدة */
async function twoTripsTo(branchId: number, app: APIRequestContext) {
  const get = async <T>(path: string): Promise<T> => (await app.get(`/api${path}`)).json();
  const post = async <T>(path: string, data: object = {}): Promise<T> => {
    const response = await app.post(`/api${path}`, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  const from = (await get<{ user: { branchId: number } }>("/auth/me")).user.branchId;
  const [merchant] = (await get<{ items: { id: number }[] }>(`/merchants?branchId=${from}`)).items;
  const area = (await get<Area[]>("/areas")).find((one) => one.branchId === branchId);
  const driver = (await get<CourierRow[]>(`/couriers?branchId=${from}`)).find(
    ({ isActive, onLeave }) => isActive && !onLeave,
  );
  const scanAll = async (work: object, codes: string[]) => {
    const { id } = await post<{ id: number }>("/scan-sessions", { branchId: from, ...work });
    for (const code of codes) {
      const requestId = crypto.randomUUID();
      const { scan } = await post<ScanResult>(`/scan-sessions/${id}/scans`, { requestId, code });
      expect(scan.ok, scan.message).toBe(true);
    }
  };
  const stored = async (): Promise<string> => {
    const { number } = await post<{ number: string }>("/shipments", {
      ...{ requestId: crypto.randomUUID(), merchantId: merchant?.id, storeId: null },
      ...{ reference: null, recipientName: "أم حسين", recipientPhone: "07701234567" },
      ...{ recipientPhone2: null, governorate: area?.governorate, areaId: area?.id },
      ...{ address: "قرب الجسر", codAmount: 50_000, declaredValue: null, pieces: 1 },
      ...{ description: null, notes: null, allowOpen: false },
    });
    return number;
  };
  const send = async (numbers: string[]): Promise<number> => {
    const { id } = await post<{ id: number }>("/trips", {
      ...{ fromBranchId: from, toBranchId: branchId, driverId: driver?.courierId, vehicle: null },
      ...{ expectedAt: new Date(Date.now() + 3_600_000).toISOString(), isRelay: true },
    });
    await scanAll({ kind: "load", tripId: id }, numbers);
    await post(`/trips/${id}/leave`);
    return id;
  };
  const numbers = [await stored(), await stored(), await stored()] as const;
  await scanAll({ kind: "receive" }, [...numbers]);
  const [first, second, stranger] = numbers;
  return { mine: await send([first, second]), other: await send([stranger]), numbers };
}

test("استلام رحلة: سؤال عن شحنة رحلة أخرى، وما نقص في النهاية", async ({
  page,
  playwright,
  baseURL,
}) => {
  const origin = baseURL ?? "";
  const baghdad = await playwright.request.newContext({
    ...{ baseURL: origin, extraHTTPHeaders: { origin } },
    storageState: await signedInOnce(playwright, origin, BAGHDAD_STORE_PHONE),
  });
  const { mine, other, numbers } = await twoTripsTo(await branchOf(page), baghdad);
  const [first, second, stranger] = numbers;

  await page.goto(`/trips/${mine}`);
  await page.getByRole("button", { name: /امسح ما وصل/ }).click();
  await expect(page.getByText("امسح أول شحنة")).toBeVisible();
  await scan(page, first);
  await expect(page.getByRole("status")).toContainText(first);
  // حفظ الخادم السؤال، ثم انقطع الاتصال قبل ظهور الجواب للموظف.
  const scansPath = "**/api/scan-sessions/*/scans";
  const attempts: string[] = [];
  await page.route(scansPath, async (route) => {
    attempts.push(route.request().postDataJSON().requestId);
    if (attempts.length > 1) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    expect((await response.json()).otherTrip.id).toBe(other);
    return route.abort("internetdisconnected");
  });
  await scan(page, stranger);
  const question = page.getByRole("dialog", { name: "هل تستلمها الآن؟" });
  await expect(question).toContainText(`رحلة ${other}`, { timeout: 15_000 });
  await page.unroute(scansPath);
  expect(attempts).toEqual([expect.any(String), attempts[0]]);
  await shot(page, "ware-other-trip");
  // مسحة جاءت قبل الجواب لا تجيب عنه، مع أن الماسح يرسل Enter
  await scan(page, second);
  await expect(question).toBeVisible();
  await expect(page.locator("footer .figure")).toHaveText(/^1/);
  await question.getByRole("button", { name: "نعم، أستلمها" }).click();
  await expect(page.getByRole("status")).toContainText(`استُلمت من رحلة ${other}`);
  await scan(page, "999888777");
  await expect(page.getByRole("status")).toContainText("ليست من شحنات هذا النظام");

  await page.getByRole("button", { name: "إنهاء" }).click();
  const end = page.getByRole("dialog", { name: /لم تُمسح/ });
  await expect(end).toContainText(second);
  await expect(end).toContainText("999888777");
  await expect(end).not.toContainText(stranger);
  await shotAll(page, "ware-missing");
  // الأقرب ما لا يفتح قضية على السائق: الباقي ما زال ينزل من السيارة في أغلب المرات
  await expect(end.getByRole("button", { name: /أكملها|أغلقها/ })).toHaveText([
    "أكملها لاحقاً",
    /^أغلقها وأبلّغ عن/,
  ]);
  await end.getByRole("button", { name: "أكملها لاحقاً" }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${mine}$`));
  await expect(page.getByText("ناقصة")).toHaveCount(0);
  await page.getByRole("button", { name: "امسح ما وصل، بقيت 1" }).click();
  await page.getByRole("button", { name: "إنهاء" }).click();
  await end.getByRole("button", { name: /أغلقها وأبلّغ عن/ }).click();
  await page.getByLabel("ما تعرفه عنها").fill("لم تكن في السيارة");
  await page.getByRole("button", { name: /وأغلق الرحلة/ }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${mine}$`));
  await expect(page.getByText("ناقصة").first()).toBeVisible();
});
