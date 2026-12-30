/**
 * من فوق الفرع: مدير الإقليم، ثم مدير الشركة، ثم المدقق الذي يجد ما فعلاه باسميهما.
 * راجع docs/people.md
 */
import { AUDIT_ACTIONS, type Payout, type RemitBranch } from "@dahab/shared";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER, openSection, shotAll, signedInOnce } from "../helpers.ts";
import { openEveryScreen } from "./looking.ts";

test.describe.configure({ mode: "serial" });

const REGION_MANAGER = "07700000002";
const AUDITOR = "07700000005";
/** فوق حد الفرع، راجع apps/api/src/cli/demo/money-scenes.ts */
const LARGE = "أزياء ليان النجف";

type Session = string | Awaited<ReturnType<typeof signedInOnce>>;
async function arrive(browser: Browser, storageState: Session): Promise<Page> {
  const page = await (await browser.newContext({ storageState })).newPage();
  await page.goto("/");
  return page;
}

test("مدير الإقليم: يوافق ثانياً على دفعة فوق حد الفرع، ثم يفتح فرعاً لم ينتهِ يومه", async ({
  browser,
  playwright,
  baseURL,
}) => {
  // وافق مدير الفرع أولاً، من شاشته في money.spec.ts
  const origin = baseURL ?? "";
  const manager = await playwright.request.newContext({
    ...{ baseURL: origin, storageState: MANAGER.session, extraHTTPHeaders: { origin } },
  });
  const waiting = await (await manager.get("/api/payouts?view=approve")).json();
  const large = waiting.items.find((one: Payout) => one.merchantName === LARGE);
  if (large?.actions.includes("approve")) await manager.post(`/api/payouts/${large.id}/approve`);

  const page = await arrive(browser, await signedInOnce(playwright, origin, REGION_MANAGER));
  await page.getByRole("link", { name: /دفعات تجار تنتظر الموافقة/ }).click();
  await page.getByRole("button", { name: new RegExp(LARGE) }).click();
  await expect(page.getByText("وافق أولاً")).toBeVisible();
  await expect(page).toHaveURL(/id=\d+/);
  const approval = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/payouts\/\d+\/approve$/.test(r.url()),
  );
  await page.getByRole("button", { name: /^وافق على دفع/ }).click();
  expect((await approval).ok()).toBe(true);
  // لا يغادر قبل اكتمال إغلاق الدفعة في العنوان، فقد يتزامن مع الانتقال إلى الفروع.
  await page.waitForURL((url) => url.pathname === "/payouts" && !url.searchParams.has("id"));
  await expect(page.getByRole("button", { name: /^وافق على دفع/ })).toHaveCount(0);

  await openSection(page, "الفروع");
  await expect(page).toHaveURL(/\/branches$/);
  const unclosed = page.getByRole("button", { name: /^لم ينتهِ يومها/ });
  await expect(unclosed).toBeVisible();
  await unclosed.click();
  await page
    .getByRole("link", { name: /^فتح فرع/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("يوم فرع");
  await shotAll(page, "people-region");
});

test("مدير الشركة: يرى أين النقد، ويعتمد توريد فرع", async ({ browser }) => {
  const page = await arrive(browser, ADMIN.session);
  await expect(page.getByRole("heading", { name: "أين النقد الآن (د.ع)" })).toBeVisible();
  const branches: RemitBranch[] = await (await page.request.get("/api/remit-branches")).json();
  // فرع بغداد لحكاية المحاسب العام في roles.spec.ts
  const branch = branches.find(
    ({ required, open, branchName }) => required && !open && !branchName.includes("الكرخ"),
  );
  await openSection(page, "القسم المالي");
  await page.getByRole("link", { name: "التوريد" }).first().click();
  await page.getByRole("link", { name: `توريد ${branch?.branchName}` }).click();
  await page.getByRole("button", { name: "اعتمد التوريد" }).click();
  await expect(page.getByRole("button", { name: "اعتمد التوريد" })).toHaveCount(0);
});

test("المدقق: يفتح كل شاشة ولا يغيّر شيئاً، ويجد في السجل من وافق ومن اعتمد", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const page = await arrive(browser, await signedInOnce(playwright, baseURL ?? "", AUDITOR));
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`);
  });
  await openEveryScreen(page);

  // ما فعله من فوق الفرع قبل قليل، باسم من فعله
  const origin = baseURL ?? "";
  const done = [
    [await signedInOnce(playwright, origin, REGION_MANAGER), "payout.approved", LARGE],
    [ADMIN.session, "cash.transfer_approved", ""],
  ] as const;
  for (const [session, action, what] of done) {
    const who = await playwright.request.newContext({ baseURL: origin, storageState: session });
    const { user } = await (await who.get("/api/auth/me")).json();
    await page.goto(`/settings/audit?action=${action}`);
    const lines = page.getByRole("listitem").filter({ hasText: AUDIT_ACTIONS[action] });
    await expect(
      lines.filter({ hasText: user.fullName }).filter({ hasText: what }).first(),
    ).toBeVisible();
  }
  await shotAll(page, "people-auditor");
  expect(writes).toEqual([]);
});
