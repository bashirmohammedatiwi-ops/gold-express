import { type Me, maskPhone, type TicketDetail } from "@dahab/shared";
import { expect, type Page, type Route, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const note = "يرجى تنسيق موعد الاستلام مع المتجر وتأكيده قبل الثالثة.";

async function example(page: Page) {
  await page.clock.install();
  const { user }: Me = await (await page.request.get("/api/auth/me")).json();
  const ticket: TicketDetail = {
    id: 8001,
    topic: "pickup",
    priority: "normal",
    status: "open",
    channel: "phone",
    asker: "merchant",
    askerName: "متجر الربيع",
    merchantName: "متجر الربيع",
    branchName: "الكرادة",
    number: null,
    text: "متى يصل المندوب لاستلام طرود اليوم؟",
    ownerName: user.fullName,
    isMine: true,
    dueAt: new Date(Date.now() + 45 * 60_000).toISOString(),
    openedAt: new Date().toISOString(),
    closedAt: null,
    caseId: null,
    rating: null,
    about: null,
    openedByName: "علي حيدر",
    opensCase: false,
    payoutId: null,
    outcome: null,
    phone: maskPhone("07700007100"),
    shipment: null,
    events: [
      { id: 71, kind: "note", note: "وصل الطلب", actorName: "سالم", at: new Date().toISOString() },
    ],
    photos: [],
    steps: ["assign", "note"],
  };
  return { ticket, user };
}
const colleagues = /\/api\/tickets\/8001\/colleagues(?:\?.*)?$/;
function searchOf(route: Route, userId: string) {
  const request = route.request();
  expect(request.method()).toBe("GET");
  expect(request.headers()["x-expected-user-id"]).toBe(userId);
  const q = new URL(request.url()).searchParams.get("q") ?? "";
  expect(q).toBe(q.trim());
  return q;
}

async function start(page: Page) {
  const { ticket, user } = await example(page);
  const first = {
    id: "b73563c0-4d24-4e14-a299-255c060c22f9",
    name: "أحمد علي",
    role: "مشرف الفرع",
  };
  const second = {
    id: "7d2748e4-fada-4c24-89ca-75c1de4c0981",
    name: "سارة حسن",
    role: "متابعة ودعم",
  };
  const third = {
    id: "bda444ee-c3a5-433a-993e-38e7f90c674c",
    name: "ليث حسين",
    role: "مشرف الفرع",
  };
  let people = [first, second];
  const sent: unknown[] = [];
  const detail = "**/api/tickets/8001";
  const searches: string[] = [];
  await page.route("**/api/tickets/next", (r) =>
    r.fulfill({
      json: {
        ticket: sent.length === 0 ? ticket : null,
        mine: sent.length === 0 ? 1 : 0,
        doneToday: 3,
      },
    }),
  );
  await page.route(detail, (r) => r.fulfill({ json: ticket }));
  await page.route(`${detail}/reading`, (r) => r.fulfill({ json: { reading: null } }));
  await page.route(colleagues, (r) => {
    const q = searchOf(r, user.id);
    searches.push(q);
    const rows = q === "متابعه" ? [second] : q === "احمد مُشرف" ? [first] : q ? [] : people;
    return r.fulfill({ json: rows });
  });
  await page.route(`${detail}/steps`, (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/support");
  await page.getByText("أفعال أخرى").first().click();
  await page.getByRole("button", { name: "أعطها لغيرك" }).click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByRole("combobox", { name: "لمن؟", exact: true });
  const search = dialog.getByRole("searchbox", { name: "بحث بالاسم أو الدور" });
  const field = dialog.getByLabel("ماذا يحتاج أن يعرف؟");
  const submit = dialog.getByRole("button", { name: "أعطها له", exact: true });
  await field.fill(note);
  await select.selectOption(first.id);
  await search.fill("  متابعه  ");
  await expect(submit).toBeDisabled();
  await expect.poll(() => searches.at(-1)).toBe("متابعه");
  await expect(select).toHaveValue("");
  await expect(select.locator("option")).toHaveCount(2);
  await expect(select.locator("option").last()).toHaveText("سارة حسن، متابعة ودعم");
  await expect(submit).toBeDisabled();
  await search.fill("احمد مُشرف");
  await expect.poll(() => searches.at(-1)).toBe("احمد مُشرف");
  await expect(select.locator("option").last()).toHaveText("أحمد علي، مشرف الفرع");
  await expect(select).toHaveValue("");
  await select.selectOption(first.id);
  await dialog.getByRole("button", { name: "مسح البحث" }).click();
  await expect(select.locator("option")).toHaveCount(3);
  await expect(select).toHaveValue(first.id);
  await expect(submit).toBeEnabled();

  // نفس طول القائمة لا يعني بقاء الشخص المختار فيها.
  people = [third, second];
  const reloaded = page.waitForResponse(colleagues);
  await page.clock.fastForward(31_000);
  await reloaded;
  await expect(select.locator("option")).toHaveCount(3);
  await expect(select.locator(`option[value="${first.id}"]`)).toHaveCount(0);
  await expect(select).toHaveValue("");
  await expect(submit).toBeDisabled();
  await expect(field).toHaveValue(note);
  await select.selectOption(second.id);
  await expect(submit).toBeEnabled();
  expect(sent).toHaveLength(0);
  return {
    ticket,
    detail,
    dialog,
    select,
    field,
    submit,
    sent,
    userId: user.id,
    ownerId: second.id,
  };
}

for (const width of [1440, 360]) {
  test(`تغيير زملاء الدعم ومراجعة سجل التذكرة قبل تحويلها ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const { ticket, detail, dialog, select, field, submit, sent, userId, ownerId } =
      await start(page);
    await expect(dialog.getByText("بعد التحويل")).toBeVisible();
    await expect(dialog.getByText("سارة حسن · متابعة ودعم")).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW80)
      await page.screenshot({
        path: `${process.env.PREVIEW80}/${width === 360 ? "phone" : "desktop"}80.png`,
      });

    ticket.events.push({
      id: 72,
      kind: "note",
      note: "اتصل المتجر وغيّر موعد الإغلاق.",
      actorName: "علي حيدر",
      at: new Date().toISOString(),
    });
    const update = page.waitForResponse(detail);
    await page.clock.fastForward(31_000);
    await update;
    const review = dialog.getByRole("button", { name: "راجعت التحديث" });
    await expect(review).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(field).toHaveValue(note);
    await expect(select).toHaveValue(ownerId);
    await review.click();
    await expect(submit).toBeEnabled();
    expect(sent).toHaveLength(0);
    await submit.click();
    await expect(dialog).toHaveCount(0);
    expect(sent).toEqual([
      {
        step: "assign",
        ownerId,
        note,
        expectedEventId: 72,
        expectedUserId: userId,
        expectedIsMine: true,
      },
    ]);
  });
}
test("استلام نسخة قديمة لا يُعاد بعد تغيّر المسؤول", async ({ page }) => {
  const { ticket, user } = await example(page);
  ticket.steps = ["take"];
  ticket.isMine = false;
  const sent: unknown[] = [];
  await page.route("**/api/tickets/8001", (r) => r.fulfill({ json: ticket }));
  await page.route("**/api/tickets/8001/reading", (r) => r.fulfill({ json: { reading: null } }));
  await page.route("**/api/tickets/8001/steps", (r) => {
    sent.push(r.request().postDataJSON());
    ticket.steps = [];
    return r.fulfill({ status: 409, json: { code: "ticket_changed", message: "تغيّر المسؤول" } });
  });
  await page.goto("/tickets/8001");
  const take = page.getByRole("button", { name: "أنا أعمل عليها" });
  await take.click();
  await expect(take).toHaveCount(0);
  expect(sent).toEqual([
    { step: "take", expectedUserId: user.id, expectedIsMine: false, expectedEventId: 71 },
  ]);
});
test("تذكرة بلا شحنة تخفي الموضوع والقضية المرتبطين بشحنة وتطلب تحديد المشكو منه", async ({
  page,
}) => {
  const { ticket } = await example(page);
  ticket.steps = ["to_case", "retopic"];
  await page.route("**/api/tickets/8001", (r) => r.fulfill({ json: ticket }));
  await page.route("**/api/tickets/8001/reading", (r) => r.fulfill({ json: { reading: null } }));
  await page.goto("/tickets/8001");
  await page.getByText("أفعال أخرى").first().click();
  await page.getByRole("button", { name: "الموضوع غير صحيح" }).click();
  const modal = page.getByRole("dialog");
  await expect(modal.locator('option[value="where_is"]')).toHaveCount(0);
  await modal.getByRole("button", { name: "رجوع" }).click();
  await page.getByRole("button", { name: "افتح قضية" }).click();
  await expect(modal.locator('option[value="damaged"]')).toHaveCount(0);
  await modal.getByLabel("نوعها").selectOption("complaint");
  await modal.getByLabel("ماذا حدث؟").fill("طلب مراجعة من الفرع");
  await expect(modal.getByRole("button", { name: "افتح القضية" })).toBeDisabled();
});

for (const width of [1440, 360]) {
  test(`البحث في الخادم يتيح اختيار موظف خارج أول ثلاثين نتيجة ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 970 });
    const { ticket, user } = await example(page);
    const people = Array.from({ length: 31 }, (_, i) => ({
      id: `0a020182-3a4c-405d-8769-${String(i + 1).padStart(12, "0")}`,
      name: `أحمد سالم ${i + 1}`,
      role: "متابعة ودعم",
    }));
    const target = {
      id: "42c8fb62-15d8-454c-965f-1c6df11108bf",
      name: "مريم كريم",
      role: "مشرفة الاستلام",
    };
    const searches: string[] = [];
    const sent: unknown[] = [];
    await page.route("**/api/tickets/next", (route) =>
      route.fulfill({
        json: { ticket: sent.length ? null : ticket, mine: sent.length ? 0 : 1, doneToday: 0 },
      }),
    );
    await page.route("**/api/tickets/8001", (route) => route.fulfill({ json: ticket }));
    await page.route("**/api/tickets/8001/reading", (route) =>
      route.fulfill({ json: { reading: null } }),
    );
    await page.route(colleagues, (route) => {
      const q = searchOf(route, user.id);
      searches.push(q);
      const pin = new URL(route.request().url()).searchParams.get("selectedId");
      const original = pin === target.id ? [target, ...people.slice(0, 30)] : people;
      return route.fulfill({ json: !q ? original : q === "مريم الاستلام" ? [target] : [] });
    });
    await page.route("**/api/tickets/8001/steps", (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto("/support");
    await page.getByText("أفعال أخرى").first().click();
    await page.getByRole("button", { name: "أعطها لغيرك" }).click();
    const dialog = page.getByRole("dialog");
    const select = dialog.getByRole("combobox", { name: "لمن؟", exact: true });
    const search = dialog.getByRole("searchbox", { name: "بحث بالاسم أو الدور" });
    const submit = dialog.getByRole("button", { name: "أعطها له", exact: true });
    const options = select.locator('option:not([value=""])');
    await expect(options).toHaveCount(30);
    await expect(options.last()).toHaveText("أحمد سالم 30، متابعة ودعم");
    await expect(select).toHaveValue("");
    await dialog.getByLabel("ماذا يحتاج أن يعرف؟").fill(note);
    await search.fill("   مريم الاستلام   ");
    await expect.poll(() => searches.at(-1)).toBe("مريم الاستلام");
    await expect(options).toHaveCount(1);
    await expect(options.first()).toHaveText("مريم كريم، مشرفة الاستلام");
    await expect(select).toHaveValue("");
    await expect(submit).toBeDisabled();
    await select.selectOption(target.id);
    await expect(submit).toBeEnabled();
    await expect(dialog.getByText("مريم كريم · مشرفة الاستلام")).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(sent).toHaveLength(0);
    if (process.env.PREVIEW82)
      await page.screenshot({
        path: `${process.env.PREVIEW82}/${width === 360 ? "phone" : "desktop"}82.png`,
      });
    expect(searches).toEqual(["", "مريم الاستلام"]);
    const refresh = page.waitForResponse(colleagues);
    await page.clock.fastForward(31_000);
    const refreshed = await refresh;
    expect(new URL(refreshed.url()).searchParams.get("selectedId")).toBe(target.id);
    await dialog.getByRole("button", { name: "مسح البحث" }).click();
    await expect(options).toHaveCount(30);
    await expect(select).toHaveValue(target.id);
    await submit.click();
    await expect(dialog).toHaveCount(0);
    expect(sent).toEqual([
      {
        step: "assign",
        ownerId: target.id,
        note,
        expectedEventId: 71,
        expectedUserId: user.id,
        expectedIsMine: true,
      },
    ]);
  });
}
