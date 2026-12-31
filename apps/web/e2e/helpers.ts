import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  type PlaywrightWorkerArgs,
  test,
} from "@playwright/test";
import { authenticatorCode } from "./totp.ts";

/** حسابات بيانات التجربة، راجع apps/api/src/cli/seed.ts */
export const ADMIN = { phone: "07700000001", session: "e2e/.auth/admin.json" };
export const MANAGER = { phone: "07700000003", session: "e2e/.auth/manager.json" };
export const CASHIER = { phone: "07700000007", session: "e2e/.auth/cashier.json" };
export const COURIER_PHONE = "07700000006";
/** خرج المخزن قائمته ولم يوافق عليها بعد */
export const WAITING_COURIER_PHONE = "07700000011";
export const SUPPORT_PHONE = "07700000010";
export const PASSWORD = "dahab-demo-2026";

/** صورة للمراجعة، عند تشغيل الاختبار مع SHOTS=مجلد */
export async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  if (!process.env.SHOTS) return;
  await page.waitForLoadState("networkidle");
  // تغيير الشكل يمر بألوان الشكل قبله لحظة، والصورة تُؤخذ بعدها
  await page.screenshot({
    path: `${process.env.SHOTS}/${name}.png`,
    fullPage,
    animations: "disabled",
  });
}

/** ملف للمراجعة بجانب الصور، كملصق أو كشف */
export function keepFile(name: string, body: Buffer): void {
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${name}`, body);
}

const LOOKS = [
  { look: "phone", width: 360, height: 780, theme: "light" },
  { look: "night", width: 1440, height: 900, theme: "dark" },
  { look: "desktop", width: 1440, height: 900, theme: "light" },
];
/** الشاشة نفسها على الهاتف وفي الليل. الأخيرة نهارية، فيكمل الاختبار عليها */
export async function shotAll(page: Page, name: string, focus?: Locator) {
  if (!process.env.SHOTS) return;
  for (const { look, width, height, theme } of LOOKS) {
    await page.setViewportSize({ width, height });
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await focus?.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await shot(page, `${name}-${look}`);
  }
}

/** حال لا يصل إليها فحص الصفحات: لا يخرج شيء من عرض هاتف ضيق، ثم صورها */
export async function fitsPhone(page: Page, name: string, focus?: Locator): Promise<void> {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 780 });
  const wide = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  expect(await page.evaluate(wide), name).toBe(0);
  if (before) await page.setViewportSize(before);
  await shotAll(page, name, focus);
}

/** الرئيسية تعرض أهم الأمور، ثلاثة في الفرع وستة في الإدارة، وما بعدها خلف سطر */
export const showAllDecisions = (page: Page) => page.getByText(/^ينتظر أيضاً/).click();

/** هاتف مندوب دخل تطبيقه، بلا شاشته */
export async function phoneOf(
  playwright: PlaywrightWorkerArgs["playwright"],
  origin: string,
  phone: string,
): Promise<APIRequestContext> {
  const app = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  await app.post("/api/auth/login", { data: { phone, password: PASSWORD } });
  return app;
}

/** يوم مستقل لكل اختبار، فلا يرث عُهدة مندوب التجربة إذا مرّ منتصف ليل بغداد. */
export async function freshCourier(
  playwright: PlaywrightWorkerArgs["playwright"],
  origin: string,
  fullName: string,
) {
  const options = { baseURL: origin, extraHTTPHeaders: { origin } };
  const manager = await playwright.request.newContext({
    ...options,
    storageState: MANAGER.session,
  });
  const phone = `0774${String(Date.now()).slice(-7)}`;
  try {
    const me = await manager.get("/api/auth/me");
    expect(me.ok(), await me.text()).toBe(true);
    const { user } = await me.json();
    const hired = await manager.post("/api/users", {
      data: {
        fullName,
        phone,
        scope: "branch",
        branchId: user.branchId,
        stationId: null,
        regionId: null,
        role: "courier",
      },
    });
    expect(hired.ok(), hired.ok() ? "" : await hired.text()).toBe(true);
    const {
      user: { id },
      temporaryPassword,
    }: { user: { id: string }; temporaryPassword: string } = await hired.json();
    const storageState = await signedIn(playwright, origin, { phone, password: temporaryPassword });
    return { id, storageState };
  } finally {
    await manager.dispose();
  }
}

export async function enterPassword(page: Page, phone: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("رقم الموبايل").fill(phone);
  await page.getByLabel("كلمة السر").fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
}

/** يعيد الرموز الاحتياطية */
export async function setUpMfa(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "ابدأ الإعداد" }).click();
  await expect(page.getByAltText("رمز QR لإعداد التحقق بخطوتين")).toBeVisible();
  await shot(page, "sign-in-mfa");
  await page.getByText("اكتب المفتاح يدوياً").click();
  const secret = (await page.locator("details code").textContent()) ?? "";
  await page.getByLabel("الرمز", { exact: true }).fill(authenticatorCode(secret.trim()));
  await page.getByRole("button", { name: "تفعيل" }).click();
  await expect(page.getByText("احفظ هذه الرموز الاحتياطية")).toBeVisible();
  const codes = await page.locator("main li").allTextContents();
  await page.getByRole("button", { name: "حفظتها، افتح النظام" }).click();
  await expect(page.getByRole("navigation", { name: "الأقسام" })).toBeVisible();
  return codes;
}

/** القسم أول ما في القائمة بهذا الاسم. شاشة تحته قد تحمل اسمه */
export const openSection = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "الأقسام" }).getByRole("link", { name }).first().click();

/** زر الشحنة الواحد، ثم ما حدث لها باسم ما يُسجل به */
export async function whatHappened(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "ماذا حدث؟" }).click();
  await page.getByRole("dialog", { name: "ماذا حدث؟" }).getByRole("button", { name }).click();
}

/** يسجل شحنة لتاجر في النجف ويفتحها، ويعيد رقمها */
export async function createShipment(page: Page): Promise<string> {
  await page.goto("/shipments/new");
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  await page.getByLabel("هاتف الزبون").fill("0770 555 1234");
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await expect(page.getByText(/5,000/).first()).toBeVisible();
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("المبلغ من الزبون").fill("45000");
  await shot(page, "shipment-new", true);
  await page.getByRole("button", { name: "حفظ وفتح الشحنة" }).click();
  await page.waitForURL(/\/shipments\/\d{10}$/);
  return page.url().slice(-10);
}

/** لا نعتمد على ما تركته الاختبارات السابقة في أول صفحة من شحنات الفرع */
export async function storeShipment(page: Page) {
  const number = await createShipment(page);
  const stored = await page.request.post(`/api/shipments/${number}/operations`, {
    headers: { origin: new URL(page.url()).origin },
    data: { requestId: crypto.randomUUID(), operation: "warehouse_in" },
  });
  expect(stored.ok(), await stored.text()).toBe(true);
  return number;
}

type StoredSession = Awaited<ReturnType<APIRequestContext["storageState"]>>;

/**
 * يدخل بالكلمة المعروفة مرة واحدة لكل الملفات، فرمز التحقق يُربط أول مرة وحدها.
 * تُحفظ الجلسة في مجلد نتائج التشغيل، فبعد فشل اختبار يبدأ Playwright عملية جديدة بلا ذاكرة.
 */
export async function signedInOnce(
  playwright: PlaywrightWorkerArgs["playwright"],
  origin: string,
  phone: string,
): Promise<StoredSession> {
  const folder = `${test.info().project.outputDir}/sessions`;
  const file = `${folder}/${phone}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const session = await signedIn(playwright, origin, { phone, password: PASSWORD });
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify(session));
  return session;
}

/** يدخل موظفاً من غير شاشات الدخول: يغيّر كلمته المؤقتة، ويفعّل رمزه إذا لزمه، ويعيد جلسته */
export async function signedIn(
  playwright: PlaywrightWorkerArgs["playwright"],
  origin: string,
  { phone, password }: { phone: string; password: string },
): Promise<StoredSession> {
  const app = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const post = async (path: string, data: object) => {
    const response = await app.post(`/api/auth/${path}`, { data });
    if (!response.ok()) throw new Error(`${path}: ${await response.text()}`);
    return response.json();
  };
  const stage = async () => (await (await app.get("/api/auth/me")).json()).stage;
  await post("login", { phone, password });
  let current = password;
  if ((await stage()) === "change_password") {
    current = `${PASSWORD}-new`;
    await post("password", { currentPassword: password, newPassword: current });
  }
  if ((await stage()) === "setup_mfa") {
    const { secret } = await post("mfa/setup", { password: current });
    await post("mfa/enable", { code: authenticatorCode(secret) });
  }
  return app.storageState();
}
