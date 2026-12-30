import type { Me, PayoutDetail } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

function payout(id: number, branchId: number, merchantName: string): PayoutDetail {
  return {
    id,
    merchantId: id,
    merchantName,
    branchId,
    branchName: branchId === 7 ? "الكرادة" : "النجف",
    amount: 175000,
    method: "at_branch",
    status: "reviewed",
    lineCount: 0,
    preparedByName: "سالم علي",
    reviewedByName: "مريم حيدر",
    createdAt: new Date().toISOString(),
    dueAt: new Date(Date.now() + 3600000).toISOString(),
    firstApprovedByName: null,
    approvedByName: null,
    paidByName: null,
    carrierName: null,
    receiverName: null,
    outAt: null,
    paidAt: null,
    refusal: null,
    note: null,
    replacesId: null,
    needsSecond: false,
    isFromApp: false,
    ownerBy: null,
    actions: ["approve"],
    lines: [],
    earlyCount: 0,
    takenCount: 0,
    receivers: [],
    heldUntil: null,
  };
}
const first = payout(911, 7, "أزهار الكرادة");
const linked = payout(912, 7, "مكتبة الأفق");
const other = payout(913, 9, "أقمشة النجف");
const counts = { review: 0, approve: 2, hand: 0 };

async function setup(page: Page, branch = false, prepare = false) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  me.user.permissions = ["dashboard.use", "branches.read", "merchants.read", "payouts.approve"];
  if (prepare) me.user.permissions.push("payouts.prepare");
  if (branch) {
    me.user.scope = "branch";
    me.user.branchId = 7;
    me.user.branchName = "الكرادة";
  }
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/api/branches", (r) =>
    r.fulfill({
      json: [
        { id: 7, name: "الكرادة" },
        { id: 9, name: "النجف" },
      ],
    }),
  );
  const calls: string[] = [];
  const replies = { deny: "", rows: [first], detail: linked };
  await page.route(/\/api\/payout(?:s|-counts)(?:\?|\/|$)/, (r) => {
    const req = r.request();
    const { pathname, searchParams } = new URL(req.url());
    expect(req.method()).toBe("GET");
    expect(req.headers()["x-expected-user-id"]).toBe(me.user.id);
    calls.push(pathname);
    if (pathname === replies.deny)
      return r.fulfill({ status: 403, json: { message: "انتهت الصلاحية", code: "forbidden" } });
    if (pathname.endsWith("-counts")) return r.fulfill({ json: counts });
    if (pathname === "/api/payouts") {
      const rows = searchParams.get("branchId") === "9" ? [other] : replies.rows;
      return r.fulfill({ json: { items: rows, nextCursor: 910 } });
    }
    const detail = pathname.endsWith("/911")
      ? first
      : pathname.endsWith("/913")
        ? other
        : replies.detail;
    return r.fulfill({ json: detail });
  });
  return {
    userId: me.user.id,
    calls,
    replies,
    approve: page.getByRole("button", { name: /^وافق على دفع/ }),
  };
}

test("رابط دفعة غير صالح أو فرع آخر لا يطلب حتى الأعداد", async ({ page }) => {
  const { calls } = await setup(page, true);
  for (const filter of [
    "branchId=9&id=912",
    "branchId=7&id=1e2",
    "id=2147483648",
    "id=911&id=912",
    "view=wrong",
  ]) {
    await page.goto(`/payouts?${filter}`);
    await expect(page.getByText(/تعذّر تطبيق رابط الدفعات/)).toBeVisible();
  }
  expect(calls).toEqual([]);
  await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
  await expect(page.getByRole("button", { name: /أزهار الكرادة/ })).toBeVisible();
});

test("دفعة خارج الصفحة الأولى تفتح برابط صحيح بعد التحقق من الفرع", async ({ page }) => {
  const { calls, approve } = await setup(page);
  await page.goto("/payouts?branchId=٧&id=٩١٢");
  await expect(page.getByText(/الدفعة المطلوبة ليست ضمن الصفوف/)).toBeVisible();
  await expect(approve).toBeVisible();
  await expect(page.getByText(/مكتبة الأفق/)).toBeVisible();
  expect(calls).toEqual(["/api/payout-counts", "/api/payouts", "/api/payouts/912"]);
  await page.getByRole("button", { name: "العودة إلى القائمة" }).click();
  await expect(page).not.toHaveURL(/[?&]id=/);
  await expect(page.getByText(/مكتبة الأفق/)).toHaveCount(0);
  await expect(approve).toBeVisible();
});

test("تبديل الفرع يخفي أي دفعة وإجراء سابقين حتى اكتمال القائمة", async ({ page }) => {
  const { approve, calls } = await setup(page);
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/payouts\?.*branchId=9/, async (r) => {
    await wait;
    return r.fallback();
  });
  await page.goto("/payouts?view=approve&branchId=7&id=911");
  await expect(approve).toBeVisible();
  const pending = page.waitForRequest(/\/api\/payouts\?.*branchId=9/);
  await page.getByRole("combobox", { name: "الفرع", exact: true }).selectOption("9");
  await pending;
  await expect(page).not.toHaveURL(/[?&]id=/);
  await expect(page.getByText(/أزهار الكرادة/)).toHaveCount(0);
  await expect(approve).toHaveCount(0);
  expect(calls).not.toContain("/api/payouts/913");
  release();
  await expect(page.getByRole("button", { name: /أقمشة النجف/ })).toBeVisible();
  await expect(approve).toBeVisible();
});

test("تعارض رقم الدفعة أو فرعها يمنع ظهور التفاصيل وأزرارها", async ({ page }) => {
  const { replies, approve } = await setup(page);
  for (const detail of [
    { ...other, id: 912 },
    { ...other, branchId: 7 },
  ]) {
    replies.detail = detail;
    await page.goto("/payouts?branchId=7&id=912");
    await expect(page.getByText(/الدفعة غير متاحة في هذا الفرع/)).toBeVisible();
    await expect(page.getByText(/أقمشة النجف/)).toHaveCount(0);
    await expect(approve).toHaveCount(0);
  }
});

test("رفض قراءة الأعداد أو القائمة أو عودة فرع آخر لا يفتح تفاصيل الرابط", async ({ page }) => {
  const { calls, replies, approve } = await setup(page);
  for (const deny of ["/api/payout-counts", "/api/payouts", ""]) {
    replies.deny = deny;
    replies.rows = [other];
    await page.goto("/payouts?view=approve&branchId=7&id=912");
    await expect(
      page.getByText(deny ? /تعذّر تحديث دفعات التجار/ : /لم تطابق الدفعات/),
    ).toBeVisible();
    await expect(page.getByText(/أقمشة النجف/)).toHaveCount(0);
    await expect(approve).toHaveCount(0);
  }
  expect(calls.filter((path) => path.startsWith("/api/payouts/"))).toEqual([]);
});

test("تُحجب نتائج بحث التجار عند رفض تحديثها ولا تُختار دفعة قديمة", async ({ page }) => {
  await page.clock.install();
  const { userId } = await setup(page, true, true);
  let denied = false;
  await page.route("**/api/payable-merchants?*", (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(userId);
    expect(new URL(r.request().url()).searchParams.get("branchId")).toBe("7");
    return denied
      ? r.fulfill({
          status: 403,
          json: { code: "forbidden", message: "انتهت صلاحية اختيار التاجر" },
        })
      : r.fulfill({
          json: [
            {
              merchantId: 912,
              merchantName: linked.merchantName,
              available: 210000,
              shipments: 3,
              openPayoutId: null,
            },
          ],
        });
  });
  await page.goto("/payouts?view=approve");
  await page.getByRole("button", { name: "دفعة جديدة" }).click();
  const dialog = page.getByRole("dialog");
  const choice = dialog.getByRole("button", { name: /مكتبة الأفق/ });
  await expect(choice).toBeVisible();
  denied = true;
  await page.clock.fastForward(17000);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(dialog.getByText("انتهت صلاحية اختيار التاجر")).toBeVisible();
  await expect(choice).toHaveCount(0);
});

test("إنشاء دفعة في فرع آخر يتبع فرع الدفعة التي أعادها الخادم", async ({ page }) => {
  const { userId } = await setup(page, false, true);
  await page.route("**/api/payable-merchants?*", (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(userId);
    expect(new URL(r.request().url()).searchParams.get("branchId")).toBe("9");
    return r.fulfill({
      json: [
        {
          merchantId: other.merchantId,
          merchantName: other.merchantName,
          available: other.amount,
          shipments: 8,
          openPayoutId: null,
        },
      ],
    });
  });
  const writes: unknown[] = [];
  await page.route("**/api/payouts", (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    expect(r.request().headers()["x-expected-user-id"]).toBe(userId);
    writes.push(r.request().postDataJSON());
    return r.fulfill({ json: other });
  });
  await page.goto("/payouts?view=approve&branchId=7");
  await page.getByRole("button", { name: "دفعة جديدة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "الفرع", exact: true }).selectOption("9");
  await dialog.getByRole("button", { name: /أقمشة النجف/ }).click();
  await dialog.getByLabel("المبلغ").fill(String(other.amount));
  await dialog.getByRole("button", { name: "جهّز الدفعة" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("id") === "913" && url.searchParams.get("branchId") === "9",
  );
  await expect(page.getByRole("link", { name: /أقمشة النجف/ })).toBeVisible();
  await expect(page.getByText(/الدفعة غير متاحة في هذا الفرع/)).toHaveCount(0);
  expect(writes).toEqual([
    { merchantId: other.merchantId, amount: other.amount, method: "at_branch" },
  ]);
});
