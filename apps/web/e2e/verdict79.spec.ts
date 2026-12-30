import type { TicketDetail } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
const original = "هل يمكن إرسال أقرب نقطة دالة؟";
const typed = "اتصلنا بك وتأكدنا من عنوان العمل.";
async function setup(page: Page, queue = false) {
  await page.clock.install();
  const { items } = await (await page.request.get("/api/tickets?view=open&topic=change")).json();
  const id = items.find((t: TicketDetail) => t.text.includes("عنوان عملي")).id;
  const ticket: TicketDetail = await (await page.request.get(`/api/tickets/${id}`)).json();
  ticket.isMine = true;
  ticket.steps = ["solve"];
  const sent: unknown[] = [];
  let status = 200;
  let suggestion: string | null = original;
  await page.route("**/api/tickets/next", (r) =>
    r.fulfill({ json: { ticket: sent.length ? null : ticket, mine: 1, doneToday: 0 } }),
  );
  await page.route(`**/api/tickets/${id}`, (r) =>
    r.fulfill({ status, json: status === 200 ? ticket : { code: "later", message: "حاول لاحقاً" } }),
  );
  await page.route(`**/api/tickets/${id}/reading`, (r) => {
    if (r.request().method() === "POST") {
      sent.push(r.request().postDataJSON());
      suggestion = null;
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({
      json: {
        reading: {
          summary: "استفسار",
          nextStep: null,
          topic: "change",
          priority: "normal",
          reply: suggestion,
          mayJudge: !!suggestion,
          verdict: null,
          change: null,
        },
      },
    });
  });
  await page.goto(queue ? "/support" : `/tickets/${id}`);
  const field = page.getByLabel("الجواب الذي قلته له");
  await expect(field).toHaveValue(original);
  const solve = page.getByRole("button", { name: "أجبته", exact: true });
  return {
    field,
    solve,
    sent,
    ticket,
    refresh: async (code = 200) => {
      status = code;
      const done = page.waitForResponse(`**/api/tickets/${id}`);
      await page.clock.fastForward(31000);
      await done;
    },
    change: () => {
      suggestion = "اقتراح جديد";
      ticket.events.push({
        id: 7991,
        kind: "note",
        note: "وصل تحديث من الفرع",
        actorName: "سالم",
        at: new Date().toISOString(),
      });
    },
  };
}

test("مراجعة الاقتراح الجديد لا تعتمد آخر حركة نيابة عن الموظف", async ({ page }) => {
  const { field, solve, sent, change, refresh } = await setup(page);
  await field.fill(typed);
  change();
  await refresh();
  await page.getByText("راجعت الاقتراح").click();
  await expect(solve).toBeDisabled();
  await page.getByText("راجعت التحديث").click();
  await expect(field).toHaveValue(typed);
  expect(sent).toHaveLength(0);
  await solve.click();
  await expect
    .poll(() => sent)
    .toMatchObject([{ verdict: "send", expectedEventId: 7991, text: typed }]);
});
test("رفض الاقتراح يبقي جواب الموظف بعد تعذر مؤقت", async ({ page }) => {
  const { field, sent, refresh, ticket } = await setup(page);
  await field.fill(typed);
  await page.getByText("اقتراح المساعد لا يناسب").click();
  const reason = page.getByLabel("ما الخطأ فيه؟");
  await reason.fill("العنوان مؤكد مسبقاً");
  await refresh(429);
  await expect(reason).toHaveCount(0);
  await refresh();
  await expect(reason).toHaveValue("العنوان مؤكد مسبقاً");
  await page.getByRole("button", { name: "امسحه" }).click();
  await expect(reason).toHaveCount(0);
  await expect(field).toHaveValue(typed);
  expect(sent).toMatchObject([{ verdict: "reject", expectedEventId: ticket.events.at(-1)?.id }]);
});
test("الاقتراح غير المعدل يحرك الدور مرة واحدة بعد نجاحه", async ({ page }) => {
  const { solve, sent, ticket } = await setup(page, true);
  await solve.click();
  await expect(page.getByText(/لا تذكرة تنتظرك الآن/)).toBeVisible();
  expect(sent).toMatchObject([
    { verdict: "send", text: original, expectedEventId: ticket.events.at(-1)?.id },
  ]);
});
