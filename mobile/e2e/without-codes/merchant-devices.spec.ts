/** الرموز مطفأة: يفتح صاحب الحساب تطبيقه في الفرع بكلمته، ثم يدخل من هاتف ثانٍ يوافق عليه من الأول */
import type { ActivationStarted } from "@dahab/shared";
import { expect } from "@playwright/test";
import { test } from "../fresh.ts";
import { Desk } from "../office.ts";
import { Phone, UNLINKED_OWNER } from "../phone.ts";

const MANAGER = "07700000003";
const OWN = "his-own-word-2026";
const CHANGED = "after-a-doubt-2026";

test("بلا رمز واحد: أول هاتف، ثم هاتف ثانٍ، ثم كلمة جديدة تُخرج الثاني", async ({ browser }) => {
  const manager = await Desk.withCode(MANAGER);
  const { items } = await manager.get<{ items: { id: number }[] }>(
    `/merchants?q=${UNLINKED_OWNER}`,
  );
  const { temporaryPassword } = await manager.post<ActivationStarted>(
    `/merchants/${items[0]?.id}/activation`,
    { phone: null },
  );

  const first = await Phone.open(browser, UNLINKED_OWNER);
  await first.enter(temporaryPassword);
  await first.sees("اختر كلمة سر لك");
  await first.write("كلمة السر الجديدة", OWN);
  await first.write("اكتبها مرة ثانية", OWN);
  await first.tap("احفظ وادخل");
  await first.sees("حسابك ينتظر موافقة الإدارة");
  await first.shot("codes-off-first");

  const second = await Phone.open(browser, UNLINKED_OWNER);
  await second.enter(OWN);
  await second.sees("وافق من جهازك الأول");
  await second.shot("codes-off-waits");
  await first.sees("جهاز جديد يريد الدخول إلى حسابك. هل هذا أنت؟");
  await first.shot("codes-off-asks");
  await first.tap("نعم، أنا");
  await second.sees("حسابك ينتظر موافقة الإدارة");

  await first.tap("المزيد");
  await first.tap(/بيانات حسابك/);
  await first.tap(/غيّر كلمة السر/);
  await first.write("كلمة السر الحالية", OWN);
  await first.write("كلمة السر الجديدة", CHANGED);
  await first.write("اكتبها مرة ثانية", CHANGED);
  await first.shot("codes-off-password");
  await first.tap("غيّرها");
  await first.sees("هاتفك");
  await second.page.reload();
  await expect(second.page.getByRole("button", { name: "دخول" })).toBeVisible();
});
