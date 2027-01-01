/** «ابدأ فرعك»: ما ينقص فرعاً جديداً أمام مديره وأمام الإدارة، حتى يكتمل أو تُخفى نصائحه */
import type { BranchOpenBody, BranchOpened } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, shotAll, signedIn } from "./helpers.ts";

const mark = String(Date.now()).slice(-6);
const NAME = `فرع البداية ${mark.slice(-3)}`;
const AREA = `حي البداية ${mark.slice(-3)}`;
const phoneAt = (at: number) => `079${mark}${String(at).padStart(2, "0")}`;

test.describe.configure({ mode: "serial" });
test.use({ storageState: ADMIN.session });

let branch: BranchOpened;
let session: Awaited<ReturnType<typeof signedIn>>;

const send = async <T>(page: Page, method: "POST" | "PATCH", path: string, data: object) => {
  const origin = new URL(page.url()).origin;
  const done = await page.request.fetch(`/api${path}`, { method, data, headers: { origin } });
  expect(done.ok(), await done.text()).toBe(true);
  return (await done.json()) as T;
};
const hire = (page: Page, at: number, role: string, fullName: string) =>
  send(page, "POST", "/users", {
    ...{ role, fullName, phone: phoneAt(at), scope: "branch" },
    ...{ regionId: null, branchId: branch.id, stationId: null },
  });
const list = (page: Page, title: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const line = (page: Page, title: string, name: string) =>
  list(page, title).getByRole("listitem").filter({ hasText: name });

test("الإدارة تفتح صفحة فرع بدأ ناقصاً: اللازم فوق يومه، والنصائح بجانبه", async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.goto("/");
  const body: BranchOpenBody = {
    ...{ code: `B${mark.slice(-4)}`, name: NAME, governorate: "najaf", regionId: null },
    ...{ phone: null, address: null, stage: "working", rulesFrom: null },
    manager: { fullName: "هيثم جواد الأسدي", phone: phoneAt(1) },
  };
  branch = await send<BranchOpened>(page, "POST", "/branches", body);
  const [account] = branch.accounts;
  if (!account) throw new Error("the new branch has no manager account");
  session = await signedIn(playwright, String(baseURL), {
    ...{ phone: account.phone, password: account.temporaryPassword },
  });

  await page.goto(`/branches/${branch.id}`);
  const start = list(page, `بداية ${NAME}`);
  // من يستلم النقد، والمندوب، والمناطق. السعر يُسأل عنه حين تكون له مناطق
  await expect(start.getByText("بقي 3")).toBeVisible();
  await expect(line(page, `بداية ${NAME}`, "سعر لكل مناطقه")).toHaveCount(0);
  await expect(line(page, `بداية ${NAME}`, "مناطق يوصل إليها").getByRole("link")).toHaveAttribute(
    "href",
    "/settings/areas?governorate=najaf",
  );
  await expect(
    line(page, `بداية ${NAME}`, "أول تاجر").getByRole("link", { name: "أضفه" }),
  ).toHaveAttribute("href", `/merchants?branchId=${branch.id}`);
  await shotAll(page, "start-list-company");
});

test.describe("مديره", () => {
  test("يرى في رئيسيته ما يفعله بنفسه وما يكمله غيره، ولا يتكرر في التنبيهات", async ({
    browser,
  }) => {
    const page = await (await browser.newContext({ storageState: session })).newPage();
    await page.goto("/");
    const start = list(page, "ابدأ فرعك");
    await expect(start.getByText("بقي 3")).toBeVisible();
    const areas = line(page, "ابدأ فرعك", "مناطق يوصل إليها");
    await expect(areas).toContainText("يكمله: الإدارة العامة");
    await expect(areas.getByRole("link")).toHaveCount(0);
    await expect(page.getByText("لا مندوب في الفرع بعد")).toHaveCount(0);
    await shotAll(page, "start-list-manager");

    await start.getByText(/^اكتمل: /).click();
    await expect(line(page, "ابدأ فرعك", "اكتمل:مدير الفرع")).toBeVisible();
    await line(page, "ابدأ فرعك", "مندوب")
      .filter({ hasText: "يوصل الشحنات" })
      .getByRole("link", { name: "أضف" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/users\\?branchId=${branch.id}$`));
    await page.context().close();
  });

  test("اكتمل اللازم فصار جاهزاً، والنصائح تنزل تحت يومه ثم يخفيها", async ({ page, browser }) => {
    await page.goto("/");
    await hire(page, 2, "accountant", "سراب ناجي الأسدي");
    await hire(page, 3, "courier", "حازم ناجي الأسدي");
    const area = { governorate: "najaf", name: AREA, isCenter: true, branchId: branch.id };
    await send(page, "POST", "/areas", area);

    const own = await (await browser.newContext({ storageState: session })).newPage();
    await own.goto("/");
    const start = list(own, "ابدأ فرعك");
    await expect(start.getByText("جاهز", { exact: true })).toBeVisible();
    await expect(line(own, "ابدأ فرعك", "أول عدّ للصندوق")).toContainText("يكمله: محاسب");
    await expect(line(own, "ابدأ فرعك", "مندوب لكل منطقة")).toContainText("منطقة واحدة");
    await start.scrollIntoViewIfNeeded();
    await shotAll(own, "start-list-advice", start);

    await start.getByRole("button", { name: "أخفِ النصائح" }).click();
    await expect(start).toHaveCount(0);
    await own.reload();
    await expect(own.getByRole("heading", { name: "اليوم", exact: true })).toBeVisible();
    await expect(start).toHaveCount(0);

    // نقص لازم بعدها: تعود القائمة، ونصائحها ما زالت مطوية
    await own.route(/\/api\/branches\/\d+\/needs$/, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, missing: ["courier", ...json.missing] } });
    });
    await own.reload();
    await expect(start.getByText("بقي 1")).toBeVisible();
    await expect(start.getByRole("button", { name: "أظهر النصائح" })).toBeVisible();
    await expect(line(own, "ابدأ فرعك", "أول عدّ للصندوق")).toHaveCount(0);
    await own.context().close();
  });
});
