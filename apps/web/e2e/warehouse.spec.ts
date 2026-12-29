import type { ReturnCounts, Trip, TripDetail } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { createShipment, MANAGER, shot } from "./helpers.ts";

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
  const latest = screen.getByRole("status");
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
  await expect(screen.getByRole("alert").filter({ hasText: "انقطع الاتصال" })).toBeVisible();
  await expect(latest).toContainText("888777555");
  await screen.unroute("**/api/scans?*");
  await expect(screen.getByRole("alert").filter({ hasText: "انقطع الاتصال" })).toBeHidden();
  await screen.setViewportSize({ width: 360, height: 780 });
  await shot(screen, "ware-live-phone", true);
});

test("أسباب الرفض: كل سبب وكل عدد يفتح مسحاته", async ({ page }) => {
  const session = await openWork(page, { kind: "receive" });
  await send(page, session, "777000111");
  await page.goto("/scans");
  await page.getByRole("link", { name: "أسباب الرفض" }).click();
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
  await page.getByRole("link", { name: /^قُبلت/ }).click();
  await expect(list.getByRole("heading")).toHaveText("قُبلت");
  await page.getByRole("button", { name: "30 يوماً" }).click();
  await expect(page).toHaveURL(/from=today-29/);
});

test("استلام رحلة: سؤال عن شحنة رحلة أخرى، وما نقص في النهاية", async ({ page }) => {
  const branchId = await branchOf(page);
  const { items } = await read<{ items: Trip[] }>(
    page,
    `/trips?branchId=${branchId}&heading=in&status=on_road`,
  );
  const [mine, other] = items.toSorted((a, b) => b.loaded - a.loaded);
  if (!mine || !other) throw new Error("demo data has no two trips on the road");
  const numbersOf = async ({ id }: Trip) =>
    (await read<TripDetail>(page, `/trips/${id}`)).shipments
      .filter(({ bagCode }) => bagCode === null)
      .map(({ number }) => number);
  const [first = "", second = ""] = await numbersOf(mine);
  const [stranger = ""] = await numbersOf(other);

  await page.goto(`/trips/${mine.id}`);
  await page.getByRole("button", { name: /امسح ما وصل/ }).click();
  await expect(page.getByText("امسح أول شحنة")).toBeVisible();
  await scan(page, first);
  await expect(page.getByRole("status")).toContainText(first);
  await scan(page, stranger);
  const question = page.getByRole("dialog", { name: "هل تستلمها الآن؟" });
  await expect(question).toContainText(`رحلة ${other.id}`);
  await shot(page, "ware-other-trip");
  // مسحة جاءت قبل الجواب لا تجيب عنه، مع أن الماسح يرسل Enter
  await scan(page, second);
  await expect(question).toBeVisible();
  await expect(page.locator("footer .figure")).toHaveText(/^1/);
  await question.getByRole("button", { name: "نعم، أستلمها" }).click();
  await expect(page.getByRole("status")).toContainText(`استُلمت من رحلة ${other.id}`);
  await scan(page, "999888777");
  await expect(page.getByRole("status")).toContainText("ليست من شحنات هذا النظام");

  await page.getByRole("button", { name: "إنهاء" }).click();
  const end = page.getByRole("dialog", { name: /لم تُمسح/ });
  await expect(end).toContainText(second);
  await expect(end).toContainText("999888777");
  await expect(end).not.toContainText(stranger);
  await shot(page, "ware-missing");
  await end.getByRole("button", { name: /أغلقها وأبلّغ عن/ }).click();
  await page.getByLabel("ما تعرفه عنها").fill("لم تكن في السيارة");
  await page.getByRole("button", { name: /وأغلق الرحلة/ }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${mine.id}$`));
  await expect(page.getByText("ناقصة").first()).toBeVisible();
});
