import type { Handover, MemberMe, OwnMoney, OwnShipmentList, PickupList } from "@dahab/shared";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { freshCourier, phoneOf, shotAll } from "../helpers.ts";
import { firstTime, openSection, own, ownMake } from "./merchant.ts";

/** تاجر في النجف لم يدخل من قبل */
const MERCHANT = { phone: "07821000032", name: "عطور الشرق النجف" };
const STORE_WORKER = "07700000009";
const staffSite = (baseURL: string | undefined) => (baseURL ?? "").replace("portal.", "");

async function asked<T>(app: APIRequestContext, path: string, data?: object): Promise<T> {
  const response = await (data ? app.post(`/api${path}`, { data }) : app.get(`/api${path}`));
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json();
}

/** المندوب عند باب المتجر: يعدّ كل ما فيه، ثم ينتظر كلمة التاجر */
async function countAtDoor(courier: APIRequestContext, merchant: Page) {
  const me = await own<MemberMe>(merchant, "/me");
  const { id } = await asked<{ id: number }>(courier, "/handovers", {
    ...{ merchantId: me.current?.merchantId, storeId: me.current?.stores[0]?.id ?? null },
  });
  const { left } = await asked<Handover>(courier, `/handovers/${id}`);
  for (const { number } of left) await asked(courier, `/handovers/${id}/items`, { code: number });
  await asked(courier, `/handovers/${id}/send`, {});
  return left.length;
}

test("طلب واحد من إضافته حتى يصل مبلغه: يعرف التاجر في كل خطوة أين هو وما عليه", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const staff = staffSite(baseURL);
  const { id: courierId, storageState } = await freshCourier(
    playwright,
    staff,
    "مندوب رحلة التاجر",
  );
  const courier = await playwright.request.newContext({
    baseURL: staff,
    extraHTTPHeaders: { origin: staff },
    storageState,
  });
  const store = await phoneOf(playwright, staff, STORE_WORKER);
  const act = (who: APIRequestContext, operation: string, courierId?: string) =>
    asked(who, `/shipments/${number}/operations`, {
      ...{ requestId: crypto.randomUUID(), operation, courierId },
    });

  await firstTime(page, MERCHANT.phone);
  const { current } = await own<MemberMe>(page, "/me");
  if (!current) throw new Error("لم يفتح حساب التاجر");
  const before = await own<OwnMoney>(page, "/money");

  // تضيف اختبارات الموظفين طلبات استلام؛ لا نفترض بقاء طلب هذا المتجر في أول صفحة.
  let cursor: number | null = null;
  do {
    const batch: PickupList = await asked(
      store,
      `/pickups?view=open${cursor ? `&cursor=${cursor}` : ""}`,
    );
    const old = batch.items.find(
      (item) =>
        item.merchantId === current.merchantId && item.storeId === (current.stores[0]?.id ?? null),
    );
    if (old) {
      expect(old.merchantName).toBe(MERCHANT.name);
      await asked(store, `/pickups/${old.id}/cancel`, {});
      break;
    }
    cursor = batch.nextCursor;
  } while (cursor !== null);
  // نطبع كل صفحة قبل إضافة الطلب الجديد حتى لو تجاوزت شحنات التجربة صفحة واحدة.
  cursor = null;
  do {
    const batch: OwnShipmentList = await own(
      page,
      `/shipments?place=yours&mark=unprinted${cursor ? `&cursor=${cursor}` : ""}`,
    );
    if (batch.items.length)
      await ownMake(page, "/labels/printed", { numbers: batch.items.map((order) => order.number) });
    cursor = batch.nextCursor;
  } while (cursor !== null);

  // يضيفه في شاشة واحدة، وما يبقى له ظاهر قبل أن يحفظ
  await page.getByRole("link", { name: "طلب جديد" }).first().click();
  await page.getByLabel("هاتف الزبون").fill("0770 123 9876");
  await page.getByLabel("اسم الزبون").fill("هدى سامي");
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await page.getByLabel("أقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("كم يدفع الزبون؟").fill("45000");
  await expect(page.getByRole("definition").filter({ hasText: "45,000" })).toBeVisible();
  await expect(page.getByText("لا يُرسل شيء الآن")).toBeVisible();
  await shotAll(page, "journey-new");
  await page.getByRole("button", { name: "احفظ الطلب" }).click();

  // محفوظ وليس مُرسلاً، والطباعة هي الزر التالي
  await expect(page.getByText("الطلب عندك الآن، ولم يُرسل بعد.")).toBeVisible();
  const number = new URL(page.url()).searchParams.get("saved") ?? "";
  await shotAll(page, "journey-saved");
  await page.getByRole("button", { name: "اطبع الملصق" }).click();
  const dialog = page.getByRole("dialog");
  await shotAll(page, "journey-print");
  const label = dialog.getByRole("link", { name: "افتح الملصق واطبعه" });
  const kind = await label.evaluate(async (link: HTMLAnchorElement) =>
    (await fetch(link.href)).headers.get("content-type"),
  );
  expect(kind).toBe("application/pdf");
  await label.click();
  // فتح الملف لا يعني أنه طُبع، فيُسأل
  await dialog.getByRole("button", { name: "نعم، طُبع" }).click();
  await expect(page.getByText("ألصق الملصق على الطرد. الطلب ما زال عندك.")).toBeVisible();
  await shotAll(page, "journey-printed");
  // من يطبعه ثانية لا يُسأل: هو مطبوع
  await page.goto(`/orders/${number}`);
  await page.getByRole("button", { name: "اطبع ثانية" }).click();
  await page.waitForLoadState("networkidle");
  await label.click();
  await expect(dialog).toHaveCount(0);
  await page.goto(`/orders/new?saved=${number}`);

  // يطلب المندوب لما في هذا المتجر
  await page.getByRole("link", { name: "اطلب المندوب" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "للمندوب" })).toBeVisible();
  await page.getByRole("button", { name: "اطلب المندوب" }).click();
  await expect(page.getByText("المندوب يأتيك")).toBeVisible();
  await shotAll(page, "journey-asked");

  // يعدّها المندوب، فيؤكد التاجر العدد
  const count = await countAtDoor(courier, page);
  // يظهر له وحده، والصفحة تسأل كل نصف دقيقة
  await page.getByRole("link", { name: "راجع وأكّد" }).click({ timeout: 40_000 });
  await expect(page.getByText("هدى سامي")).toBeVisible();
  await shotAll(page, "journey-count");
  await page.getByRole("button", { name: `نعم، أخذ ${count}` }).click();
  // العدد ظاهر قبل التأكيد أيضاً. ننتظر السند حتى لا يقطع الانتقال طلب الإجابة.
  await expect(page.getByText(/^أكّد العدد |^أُكّد العدد\./)).toBeVisible();
  await expect(page.getByText("هدى سامي")).toBeVisible();

  // ثم يراه يتحرك من مكان إلى مكان
  const road = page.getByRole("list", { name: "طريق الطلب" });
  await page.goto(`/orders/${number}`);
  await expect(road.locator("[aria-current]")).toContainText("عند الشركة");
  await act(store, "warehouse_in");
  await act(store, "go_out", courierId);
  await asked(courier, `/couriers/${courierId}/day/accept`, { count: 1, amount: 45_000 });
  await page.goto("/orders?place=courier");
  await page.getByRole("link", { name: "هدى سامي" }).click();
  await expect(road.locator("[aria-current]")).toContainText("مع المندوب");
  await shotAll(page, "journey-courier");
  await act(courier, "deliver");
  await courier.dispose();
  await store.dispose();
  await page.reload();
  await expect(page.getByText(/^وصل|^سُلّم/).first()).toBeVisible();
  await shotAll(page, "journey-arrived");

  // ويرى مبلغه: وصل زبونه، ونقده في الطريق إلينا
  const net = 45_000 - 5_000;
  expect((await own<OwnMoney>(page, "/money")).waiting - before.waiting).toBe(net);
  await openSection(page, "المال");
  await page.getByRole("link", { name: /عند المندوبين/ }).click();
  await expect(page.getByRole("link", { name: /هدى سامي/ })).toBeVisible();
  await shotAll(page, "journey-money");
});
