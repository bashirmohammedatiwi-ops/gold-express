import type { FollowUpTask, NextFollowUp } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { enterPassword, SUPPORT_PHONE } from "./helpers.ts";

/** حجز المهمة التالية نجح في الخادم لكن الرد ضاع. لا نسحب شيئاً من قائمة التجربة المشتركة. */
for (const loseCall of [false, true])
  test(
    loseCall
      ? "عند ضياع تأكيد الاتصال يُعاد نفس الطلب قبل جلب التالية"
      : "تُحفظ نتيجة الاتصال مرة واحدة وتُستعاد المهمة المحجوزة بعد ضياع الرد",
    async ({ page }) => {
      const now = new Date().toISOString();
      const first: FollowUpTask = {
        id: 381,
        number: "2600000381",
        kind: "high_value",
        branchName: "فرع النجف",
        merchantName: "متجر التجربة",
        recipientName: "سالم حسن",
        areaName: "حي السلام",
        address: "قرب المدرسة",
        party: "customer",
        phones: ["07705550121"],
        unanswered: 0,
        nextAt: now,
        openedAt: now,
        heldUntil: new Date(Date.now() + 3_600_000).toISOString(),
        note: null,
        status: "at_warehouse",
        courierName: null,
        attempts: 0,
        failureReason: null,
        reasonText: null,
        failedAt: null,
        codAmount: 500_000,
        calls: [],
        dateFrom: now.slice(0, 10),
        dateUntil: null,
        canConfirmReturn: false,
      };
      const reserved: FollowUpTask = {
        ...first,
        id: 382,
        number: "2600000382",
        recipientName: "مريم علي",
        phones: ["07705550122"],
      };
      const actions: string[] = [];
      const bodies: unknown[] = [];
      let held = first;
      await page.route("**/api/follow-ups/mine", (route) => {
        expect(route.request().method()).toBe("GET");
        if (held === reserved) actions.push("read-reservation");
        const json: NextFollowUp = {
          task: held,
          doneToday: held === first ? 0 : 1,
          waiting: held === first ? 1 : 0,
          later: 0,
          nextAt: null,
        };
        return route.fulfill({ json });
      });
      await page.route("**/api/shipments/*/calls", (route) => {
        const request = route.request();
        expect(request.method()).toBe("POST");
        expect(request.url()).toContain(`/shipments/${first.number}/calls`);
        expect(request.postDataJSON()).toMatchObject({ party: "customer", result: "no_answer" });
        bodies.push(request.postDataJSON());
        if (loseCall && bodies.length === 1) return route.abort("connectionreset");
        actions.push("call");
        return route.fulfill({ json: { ok: true } });
      });
      await page.route("**/api/follow-ups/next", (route) => {
        expect(route.request().method()).toBe("POST");
        actions.push("next");
        held = reserved;
        return route.abort("connectionreset");
      });
      await enterPassword(page, SUPPORT_PHONE);
      await expect(page.getByText("سالم حسن", { exact: true })).toBeVisible();
      const phone = page.getByRole("link", { name: /^اتصل/ }).first();
      await expect(phone).toHaveAttribute("href", "tel:07705550121");
      await phone.evaluate((link) =>
        link.addEventListener("click", (event) => event.preventDefault(), { once: true }),
      );
      await phone.click();
      const result = page.getByRole("button", { name: "لم يرد", exact: true });
      await result.click();
      if (loseCall) {
        const verify = page.getByRole("button", { name: "تحقّق من حفظ المكالمة" });
        await expect(verify).toBeVisible();
        await expect(result).toBeHidden();
        expect(actions).toEqual([]);
        if (process.env.PREVIEW38)
          await page.screenshot({ path: `${process.env.PREVIEW38}/verify38.png` });
        await verify.click();
      }
      const retry = page.getByRole("button", { name: "أعد جلب المهمة" });
      await expect(retry).toBeVisible();
      expect(bodies).toHaveLength(loseCall ? 2 : 1);
      if (loseCall) expect(bodies[1]).toEqual(bodies[0]);
      await expect(page.getByRole("status").filter({ hasText: "حُفظ: لم يرد" })).toBeVisible();
      await expect(page.getByText("تعذّر جلب المهمة التالية")).toBeVisible();
      await expect(result).toBeHidden();
      await expect(page.locator('a[href="tel:07705550121"]')).toHaveCount(0);
      expect(actions).toEqual(["call", "next"]);
      if (process.env.PREVIEW38)
        await page.screenshot({ path: `${process.env.PREVIEW38}/follow38.png` });
      await retry.click();
      await expect(page.getByText("مريم علي", { exact: true })).toBeVisible();
      await expect(phone).toHaveAttribute("href", "tel:07705550122");
      await expect(retry).toBeHidden();
      await expect(result).toBeHidden();
      // قد تحدّث الشاشة قراءتها مرة أخرى. لا تكرار لتسجيل الاتصال أو طلب الحجز.
      expect(actions.slice(0, 3)).toEqual(["call", "next", "read-reservation"]);
      expect(actions.filter((action) => action !== "read-reservation")).toEqual(["call", "next"]);
    },
  );
