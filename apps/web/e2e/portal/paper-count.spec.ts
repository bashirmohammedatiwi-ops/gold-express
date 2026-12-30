import type { OwnShipmentList } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { fitsPhone } from "../helpers.ts";
import { OWNER, own } from "./merchant.ts";

test.use({ storageState: OWNER.session });

const lookup = "**/api/merchant-app/paper-check";

async function open(page: Page) {
  await page.getByRole("button", { name: "جرد الوصولات" }).click();
  const dialog = page.getByRole("dialog", { name: "جرد الوصولات الورقية" });
  return {
    dialog,
    input: dialog.getByLabel("أرقام الوصولات أو الملصقات"),
    match: dialog.getByRole("button", { name: "طابق الوصولات" }),
  };
}

test("جرد فعلي بالأرقام العربية والقارئ لا يغيّر الطلبات أو يحسب التكرار", async ({ page }) => {
  await page.goto("/orders?place=back");
  const { items } = await own<OwnShipmentList>(page, "/shipments?place=yours");
  const first = items[0];
  if (!first) throw new Error("no order in demo");
  const changes: string[] = [];
  const batches: string[][] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/merchant-app/")) return;
    if (url.pathname.endsWith("/paper-check")) batches.push(request.postDataJSON().codes);
    else if (request.method() !== "GET") changes.push(url.pathname);
  });
  const { dialog, input, match } = await open(page);
  await input.fill(first.number.replace(/\d/g, (d) => String.fromCharCode(1632 + Number(d))));
  await input.press("Enter");
  await input.pressSequentially(first.number);
  await input.press("Enter");
  await input.pressSequentially("NO-SUCH-TEST-0230");
  await match.click();
  const summary = dialog.getByRole("status");
  await expect(summary).toContainText("مطابق 1");
  await expect(summary).toContainText("مكرر 1");
  await expect(summary).toContainText("غير معروف 1");
  await expect(dialog.getByRole("link")).toHaveAttribute("href", `/orders/${first.number}`);
  expect(batches).toHaveLength(1);
  expect(batches[0]).toHaveLength(2);
  expect(changes).toEqual([]);
  await expect(page).toHaveURL(/orders\?place=back$/);
});

test("الرقم المشترك أو الطلب المعاد بوصله لا يضاعف الجرد، ولا تُعرض بيانات الزبون", async ({
  page,
}) => {
  const calls: unknown[] = [];
  await page.route(lookup, (route) => {
    calls.push(route.request().postDataJSON());
    const one = { status: "matched", number: "1000012333" };
    return route.fulfill({
      json: [one, one, { status: "many" }, { status: "many" }, { status: "unknown" }],
    });
  });
  await page.goto("/orders?storeId=1&place=back");
  const { dialog, input, match } = await open(page);
  await input.fill("1000012333\nREF01\nMANY\nNEXT\nERR");
  await match.click();
  const summary = dialog.getByRole("status");
  await expect(summary).toContainText("مطابق 1");
  await expect(summary).toContainText("أكثر من تطابق 2");
  await expect(summary).toContainText("مكرر 1");
  await expect(summary).toContainText("غير معروف 1");
  await expect(dialog.getByRole("link")).toHaveCount(1);
  await expect(dialog).not.toContainText("private");
  expect(calls).toEqual([{ storeId: 1, codes: ["1000012333", "REF01", "MANY", "NEXT", "ERR"] }]);
  await fitsPhone(page, "portal-paper-count");
  await input.fill("NEW");
  await expect(dialog.getByRole("link")).toHaveCount(0);
});

test("حدّ الإدخال وإغلاق النافذة يوقفان طلبات المطابقة", async ({ page }) => {
  await page.goto("/orders");
  const { dialog, input, match } = await open(page);
  await input.fill("x".repeat(121));
  await expect(match).toBeDisabled();
  await input.fill(Array.from({ length: 51 }, (_, i) => String(i + 1)).join("\n"));
  await expect(match).toBeDisabled();
  await expect(dialog.getByRole("alert")).toContainText("50");
  // نترك الشبكة معلّقة ونرى هل تصل إشارة الإلغاء إلى كل قراءة بدأت.
  await page.evaluate(() => {
    const original = window.fetch.bind(window);
    const root = document.documentElement.dataset;
    window.fetch = (input, init) => {
      if (!String(input).startsWith("/api/merchant-app/paper-check")) return original(input, init);
      root.pendingPapers = String(Number(root.pendingPapers ?? 0) + 1);
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          root.stoppedPapers = String(Number(root.stoppedPapers ?? 0) + 1);
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    };
  });
  await input.fill("A\nB\nC\nD");
  await match.click();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-pending-papers", "1");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(root).toHaveAttribute("data-stopped-papers", "1");
  await expect(root).toHaveAttribute("data-pending-papers", "1");
});

test("المطّلع يرى قارئ الملصق ولا يملك جرد الوصولات", async ({ page }) => {
  await page.route("**/api/merchant-app/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({
      response,
      json: { ...me, current: { ...me.current, job: "viewer", powers: [] } },
    });
  });
  await page.goto("/orders");
  await expect(page.getByRole("button", { name: "اقرأ ملصقاً" })).toBeVisible();
  await expect(page.getByRole("button", { name: "جرد الوصولات" })).toHaveCount(0);
});

test("رفض الوصول يوقف بقية القائمة ويمسح أي نتائج جزئية", async ({ page }) => {
  let checked = 0;
  await page.route(lookup, (route) => {
    checked++;
    return route.fulfill({ status: 403, body: "private-failure" });
  });
  await page.goto("/orders");
  const { dialog, input, match } = await open(page);
  await input.fill("A\nB\nC\nD");
  await match.click();
  await expect(dialog.getByRole("alert")).toContainText("صلاحية الدخول");
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await expect(dialog).not.toContainText("private-failure");
  expect(checked).toBe(1);
});
