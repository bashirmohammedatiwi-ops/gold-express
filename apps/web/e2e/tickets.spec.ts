import type { Ticket, TicketBody, TicketOpened } from "@dahab/shared";
import { type APIRequestContext, expect, type Locator, type Page, test } from "@playwright/test";
import { enterPassword, MANAGER, SUPPORT_PHONE, shot, signedInOnce } from "./helpers.ts";

test("بلاغ التاجر عن بضاعة تالفة تظهر صوره في التذكرة وفي قضيتها", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/tickets?view=in_case");
  await page.getByRole("link", { name: /تالفة.*أزياء ليان/ }).click();
  await expect(page.getByText(/العلبة مفتوحة/).first()).toBeVisible();
  const thumbs = page.getByRole("list", { name: "الصور" }).getByRole("img");
  await expect(thumbs).toHaveCount(2);
  const isShown = (image: Locator) =>
    image.evaluate((one) => (one as HTMLImageElement).naturalWidth > 0);
  await expect.poll(() => isShown(thumbs.first())).toBe(true);
  await shot(page, "ticket-photos");
  await page.getByRole("button", { name: "الصورة 1" }).click();
  await expect(page.getByRole("dialog")).toContainText(/التُقطت/);
  await expect.poll(() => isShown(page.getByRole("dialog").getByRole("img"))).toBe(true);
  await shot(page, "ticket-photo-open");
  await page.getByRole("button", { name: "إغلاق" }).click();
  await page.getByRole("link", { name: /^\d+$/ }).last().click();
  await expect(page).toHaveURL(/\/cases\/\d+$/);
  await expect(page.getByRole("list", { name: "الصور" }).getByRole("img")).toHaveCount(2);
  await shot(page, "case-photos");
});

test.describe("موظف الدعم", () => {
  test.beforeEach(async ({ page }) => {
    await enterPassword(page, SUPPORT_PHONE);
    await expect(page).toHaveURL(/follow-ups\/task$/);
  });

  test("يسجل مكالمة ويقول موعد الرد، ثم يجيب عن الأعجل أولاً", async ({ page }) => {
    const courier = await urgentTicket(page, "courier_waiting");
    await page.goto("/support");
    await expect(page.getByText(`«${courier.text}»`, { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "المندوب عند الزبون الآن" }),
    ).toBeVisible();
    await shot(page, "support-now");
    await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "الزبون" }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption({ label: "شيء آخر" });
    await dialog.getByLabel("اسمه").fill("حيدر كاظم");
    await dialog.getByLabel("هاتفه").fill("07701234567");
    await dialog.getByLabel("ماذا قال؟").fill("هددني المندوب بسلاح عند الباب");
    await shot(page, "ticket-open");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByRole("dialog")).toContainText("أولويتها: طارئ");
    await shot(page, "ticket-opened");
    await page.getByRole("button", { name: "تم" }).click();

    await page.getByRole("button", { name: /أظهر رقمه/ }).click();
    await expect(page.getByRole("link", { name: /اتصل/ })).toHaveAttribute("href", /^tel:07\d{9}$/);
    await page.getByLabel("الجواب الذي قلته له").fill("المبلغ في الوصل هو الصحيح، وأكده التاجر");
    const answer = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        [`/api/tickets/${courier.id}/steps`, `/api/tickets/${courier.id}/reading`].includes(
          new URL(response.url()).pathname,
        ),
    );
    await page.getByRole("button", { name: "أجبته" }).click();
    expect((await answer).ok()).toBe(true);
    await expect(page.getByRole("status")).toContainText("هذه التذكرة التالية");
  });

  test("شكوى على مدير الفرع تصل الإدارة، ولا يراها هو", async ({ page, browser }) => {
    const boss = await browser.newContext({ storageState: MANAGER.session });
    const { fullName } = (await (await boss.request.get("/api/auth/me")).json()).user;
    await page.goto("/support");
    await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "الزبون" }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption({ label: "شكوى على شخص" });
    await dialog.getByLabel("اسمه").fill("سعاد مهدي");
    await dialog.getByLabel("هاتفه").fill("07701234568");
    await dialog.getByLabel(/على من/).fill(fullName);
    await dialog
      .getByRole("button", { name: /مدير فرع/ })
      .first()
      .click();
    await dialog.getByLabel("ماذا قال؟").fill("رفض أن يسمع شكواي");
    await shot(page, "ticket-complaint");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    const opened = await page.getByRole("heading", { name: /سُجلت برقم/ }).innerText();
    const url = `/api/tickets/${opened.match(/\d+/)?.[0]}`;
    expect((await page.request.get(url)).status()).toBe(200);
    expect((await boss.request.get(url)).status()).toBe(404);
    await boss.close();
  });

  test("ما فيه خسارة لا يُجاب عنه، ويصير قضية", async ({ page, browser }) => {
    // عند تشغيل الحالة وحدها قد يسبق المندوبُ التغييرَ في الدور. يتولّاه المدير مؤقتاً.
    const earlier = await openUrgent(page, "courier_waiting");
    const origin = new URL(page.url()).origin;
    if (earlier?.isMine) {
      const manager = await browser.newContext({ storageState: MANAGER.session });
      try {
        await take(manager.request, origin, earlier.id);
      } finally {
        await manager.close();
      }
    }
    try {
      const change = await urgentTicket(page, "change");
      await page.goto("/support");
      // العاجل أولاً: تغيير تعذر، والمخزن ينتظر جواب التاجر
      await expect(page.getByRole("heading", { level: 1, name: "تغيير في شحنة" })).toBeVisible();
      await expect(page.getByText(`«${change.text}»`, { exact: true })).toBeVisible();
      // وصول الاقتراح بعد بدء الكتابة يحمي المسودة ويُلزم الموظف بمراجعة الاقتراح.
      await expect(page.getByRole("region", { name: "قراءة المساعد" })).toBeVisible();
      await expect(page.getByText("اقترحه المساعد. اقرأه قبل إرساله.")).toBeVisible();
      await page.getByLabel(/^جوابك له/).fill("المحل يفتح غداً، والعنوان صحيح");
      await page.getByRole("button", { name: "أجبته" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "شحنة تالفة أو ناقصة" }),
      ).toBeVisible();
      await expect(page.getByLabel(/^جوابك له|^الجواب الذي/)).toHaveCount(0);
      await shot(page, "support-loss");
      await page.getByRole("button", { name: "افتح قضية" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("نوعها").selectOption({ label: "وصلت تالفة أو ناقصة" });
      await dialog.getByLabel("ماذا حدث؟").fill("وصل نصف الطلب");
      await shot(page, "ticket-case");
      await dialog.getByRole("button", { name: "افتح القضية" }).click();
      await expect(page.getByRole("status")).toContainText("هذه التذكرة التالية");
    } finally {
      if (earlier?.isMine) await take(page.request, origin, earlier.id);
    }
  });
});

test.describe("المدير", () => {
  test.use({ storageState: MANAGER.session });

  test("تصله الطارئة، وينظر في التقييم السيئ", async ({ page, playwright, baseURL }) => {
    // لهذه الحالة مكالمتها الطارئة، حتى لو لم يسبقها اختبار موظف الدعم.
    const origin = baseURL ?? "";
    const storageState = await signedInOnce(playwright, origin, SUPPORT_PHONE);
    const support = await playwright.request.newContext({
      baseURL: origin,
      storageState,
      extraHTTPHeaders: { origin },
    });
    let opened: TicketOpened;
    try {
      const response = await support.post("/api/tickets", {
        data: {
          requestId: crypto.randomUUID(),
          asker: "customer",
          topic: "other",
          priority: null,
          number: null,
          merchantId: null,
          name: "حسن سهيل",
          phone: "07701234569",
          aboutId: null,
          text: "هددني المندوب بسلاح في الشارع",
        } satisfies TicketBody,
      });
      expect(response.ok(), await response.text()).toBe(true);
      opened = await response.json();
      expect(opened.priority).toBe("emergency");
    } finally {
      await support.dispose();
    }
    await page.goto("/tickets");
    await expect(page.getByRole("link", { name: /شيء آخر.*حسن سهيل/ })).toHaveAttribute(
      "href",
      `/tickets/${opened.id}`,
    );
    await shot(page, "tickets");
    await page.getByRole("button", { name: /تقييم سيئ/ }).click();
    await page.getByRole("link", { name: /سؤال عن سطر في الكشف/ }).click();
    await page.getByRole("button", { name: "نظرت في التقييم" }).click();
    await shot(page, "ticket-review");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ماذا فعلنا بعده؟").fill("كلمته واعتذرنا");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByRole("button", { name: "نظرت في التقييم" })).toHaveCount(0);
  });
});

// يرفع مؤقت الخادم التذكرة العاجلة بعد 15 دقيقة عمل، وقد تطول الجولة الكاملة.
// يستلم موظف الدعم تذكرة العرض نفسها إن صُعّدت، من دون تغيير المهلة أو ترتيب الدور.
async function openUrgent(page: Page, topic: "courier_waiting" | "change") {
  const response = await page.request.get(`/api/tickets?view=open&topic=${topic}`);
  expect(response.ok()).toBe(true);
  const { items }: { items: Ticket[] } = await response.json();
  return items.find(
    (one) =>
      one.priority === "urgent" &&
      (topic === "courier_waiting" ? one.asker === "customer" : one.asker === "merchant"),
  );
}

async function take(request: APIRequestContext, origin: string, id: number) {
  const taken = await request.post(`/api/tickets/${id}/steps`, {
    headers: { origin },
    data: { step: "take", expectedIsMine: false },
  });
  expect(taken.ok(), await taken.text()).toBe(true);
}

async function urgentTicket(page: Page, topic: "courier_waiting" | "change") {
  const ticket = await openUrgent(page, topic);
  if (!ticket) throw new Error(`لا توجد تذكرة عرض عاجلة من نوع ${topic}`);
  if (!ticket.isMine) await take(page.request, new URL(page.url()).origin, ticket.id);
  return ticket;
}
