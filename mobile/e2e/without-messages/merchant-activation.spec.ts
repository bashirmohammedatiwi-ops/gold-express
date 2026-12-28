/** تاجر يحضر إلى فرعه: يدخل من هاتفه بلا رسالة واحدة، ثم يفتح حساب موظفه */
import { readFileSync } from "node:fs";
import type { ActivationStarted, MerchantApprovals } from "@dahab/shared";
import { expect } from "@playwright/test";
import { authenticatorCode } from "../../../apps/web/e2e/totp.ts";
import { test } from "../fresh.ts";
import { Desk } from "../office.ts";
import { Phone, UNLINKED_OWNER } from "../phone.ts";

const ADMIN = "07700000001";
const MANAGER = "07700000003";
const OWN_PASSWORD = "his-own-word-2026";

test("من الكلمة المؤقتة حتى موافقة الإدارة، ثم موظفه", async ({ browser }) => {
  const manager = await Desk.withCode(MANAGER);
  const { items } = await manager.get<{ items: { id: number }[] }>(
    `/merchants?q=${UNLINKED_OWNER}`,
  );
  const { activation, temporaryPassword } = await manager.post<ActivationStarted>(
    `/merchants/${items[0]?.id}/activation`,
    { phone: null },
  );

  const owner = await Phone.open(browser, UNLINKED_OWNER);
  await owner.shot("off-login");
  await owner.tap(/أول مرة/);
  await owner.sees("موظف عند تاجر");
  await owner.shot("off-forgot");
  await owner.tap("عندي كلمة مؤقتة");
  await owner.enter(temporaryPassword);
  await owner.sees("اختر كلمة سر لك");
  await owner.write("كلمة السر الجديدة", OWN_PASSWORD);
  await owner.write("اكتبها مرة ثانية", OWN_PASSWORD);
  await owner.shot("off-password");
  await owner.tap("احفظ، والتالي");
  await owner.sees("اربط تطبيق المصادقة");
  await owner.shot("off-link");
  const secret = await owner.page.getByText(/^([A-Z2-7]{4} )+[A-Z2-7]{1,4}$/).textContent();
  await owner.tap("ربطته، والتالي");
  await owner.shot("off-code");
  await owner.writeToNext("الرمز", authenticatorCode((secret ?? "").replaceAll(" ", "")));
  await owner.sees("هاتفك مربوط");
  await owner.shot("off-linked");
  await owner.tap("إلى الرئيسية");
  await owner.sees("حسابك ينتظر موافقة الإدارة");
  await owner.shot("off-waiting");

  await manager.sendImage(
    `/activations/${activation.id}/paper`,
    readFileSync(new URL("../photos/label.jpg", import.meta.url)),
  );
  const admin = await Desk.withCode(ADMIN);
  const { activations } = await admin.get<MerchantApprovals>("/merchant-approvals");
  expect(activations.map(({ id }) => id)).toContain(activation.id);
  await admin.post(`/activations/${activation.id}/decision`, {
    ...{ answer: "confirmed", note: "أكد أنه حضر" },
  });
  await owner.page.reload();
  await owner.tap("حسابي");
  await owner.shot("off-account");
  await owner.tap(/فريقي/);
  await owner.tap("أضف موظفاً");
  await owner.write("الاسم", "هدى كريم");
  await owner.write("الهاتف", "07715550181");
  await owner.tap("التالي");
  await owner.tap(/^إدخال الطلبات/);
  await owner.tap("أضف هدى");
  await owner.sees("أعطِ هدى هذه الكلمة الآن");
  await owner.shot("off-given");
  const given = await owner.page.getByText(/^[a-z0-9-]{8,}$/).textContent();

  const clerk = await Phone.open(browser, "07715550181");
  await clerk.enter(given ?? "");
  await clerk.sees("اختر كلمة سر لك");
  await clerk.write("كلمة السر الجديدة", "her-own-word-2026");
  await clerk.write("اكتبها مرة ثانية", "her-own-word-2026");
  await clerk.tap("احفظ وادخل");
  await clerk.tap("أقبل وأبدأ");
  await clerk.sees("شحنة جديدة");
});
