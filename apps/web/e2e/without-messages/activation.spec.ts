/** يحضر التاجر إلى الفرع، وتتصل به الإدارة العامة على رقم عقده */
import { type APIRequestContext, expect, test } from "@playwright/test";
import { apiOrigin } from "../addresses.ts";
import { ADMIN, MANAGER, openSection, shot, showAllDecisions, signedInOnce } from "../helpers.ts";
import { authenticatorCode } from "../totp.ts";

const SHOP = "عطور الشرق النجف";
const PAPER = "../../mobile/e2e/photos/label.jpg";

/** ما يفعله التاجر في هاتفه وهو واقف في الفرع */
async function setUpPhone(phone: APIRequestContext, number: string, temporary: string) {
  const login = async (data: object) => {
    const response = await phone.post("/api/merchant-app/auth/login", {
      data: { phone: number, ...data },
    });
    if (!response.ok()) throw new Error(await response.text());
    return response.json();
  };
  const newPassword = "his-own-pass-2026";
  const { setup } = await login({ password: temporary, newPassword });
  await login({ password: newPassword, code: authenticatorCode(setup.secret) });
}

test("تفعيل حساب تاجر من الفرع حتى موافقة الإدارة", async ({ browser, playwright, baseURL }) => {
  const origin = baseURL ?? "";
  const enter = async (phone: string) => {
    const storageState = await signedInOnce(playwright, origin, phone);
    return (await browser.newContext({ storageState })).newPage();
  };
  const branch = await enter(MANAGER.phone);
  await branch.goto("/merchants");
  await branch.getByRole("searchbox").first().fill(SHOP);
  await branch
    .getByRole("link", { name: new RegExp(SHOP) })
    .first()
    .click();
  const panel = branch.locator("section", { hasText: "دخوله إلى التطبيق" });
  await expect(panel.getByText("قبل أن يحضر إلى الفرع")).toBeVisible();
  await panel.getByRole("button", { name: "ابدأ التفعيل وهو أمامك" }).click();
  await shot(branch, "activation-start");
  await branch.getByRole("button", { name: "أعطه كلمة مؤقتة" }).click();
  const given = branch.getByRole("dialog", { name: "كلمة السر المؤقتة" });
  const temporary = (await given.locator("code").textContent())?.trim() ?? "";
  const number = (await given.locator("bdi").textContent())?.trim() ?? "";
  await shot(branch, "activation-password");
  await given.getByRole("button", { name: "سلّمتها، إغلاق" }).click();
  await expect(panel.getByText("يفتح التاجر التطبيق بكلمته المؤقتة")).toBeVisible();

  const phone = await playwright.request.newContext({
    baseURL: apiOrigin,
    extraHTTPHeaders: { origin: "http://localhost:3200" },
  });
  await setUpPhone(phone, number, temporary);
  await branch.reload();
  await expect(panel.getByText("ينتظر الورقة")).toBeVisible();
  await shot(branch, "activation-paper-wait", true);
  const [printed] = await Promise.all([
    branch.waitForEvent("download"),
    panel.getByRole("button", { name: "اطبع الورقة" }).click(),
  ]);
  expect(printed.suggestedFilename()).toBe(`تفعيل ${SHOP}.pdf`);
  if (process.env.SHOTS) await printed.saveAs(`${process.env.SHOTS}/activation.pdf`);
  await panel.getByRole("button", { name: "أرفق الورقة الموقّعة" }).click();
  await branch.getByLabel("صورة الورقة").setInputFiles(PAPER);
  await shot(branch, "activation-paper");
  await branch.getByRole("button", { name: "احفظ الورقة" }).click();
  await expect(panel.getByText("عند الإدارة العامة")).toBeVisible();

  const office = await enter(ADMIN.phone);
  await office.goto("/");
  const waiting = office.getByText("تجار ينتظرون اتصالنا: 1", { exact: true });
  await expect(waiting).toBeAttached();
  if (!(await waiting.isVisible())) await showAllDecisions(office);
  await expect(waiting).toBeVisible();
  await waiting.click();
  await expect(office).toHaveURL(/\/merchants\/approvals$/);
  await expect(office.getByRole("link", { name: number })).toBeVisible();
  await shot(office, "activation-calls", true);
  await office.getByLabel(/لم يرد/).check();
  await office.getByRole("button", { name: "سجّل المحاولة" }).click();
  await expect(office.getByText(/اتصلنا به مرة واحدة ولم يرد/)).toBeVisible();
  await office.getByLabel(/نعم، حضر/).check();
  await office.getByLabel("اكتب ما قاله بكلماته").fill("نعم، حضرت اليوم ووقّعت");
  await shot(office, "activation-answer", true);
  await office.getByRole("button", { name: "وافق وافتح ماله" }).click();
  await expect(office.getByText("لا تاجر ينتظر اتصالاً.")).toBeVisible();

  await openSection(office, "إدارة التجار");
  await branch.reload();
  await expect(panel.getByText("مفعّل", { exact: true })).toBeVisible();
  await shot(branch, "activation-done", true);
});
