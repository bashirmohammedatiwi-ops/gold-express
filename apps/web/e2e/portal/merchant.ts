import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { PASSWORD } from "../helpers.ts";

/** فريق «أزياء ليان النجف» في بيانات التجربة، راجع apps/api/src/cli/seed-merchant-team.ts */
export const OWNER = { phone: "07821000030", session: "e2e/.auth/portal-owner.json" };
export const PACKING = { phone: "07700000023", session: "e2e/.auth/portal-packing.json" };
export const ACCOUNTANT = { phone: "07700000024", session: "e2e/.auth/portal-accountant.json" };
/** منصة شريكة، راجع apps/api/src/cli/demo/partner-scene.ts */
export const PARTNER = { phone: "07829000003", session: "e2e/.auth/portal-partner.json" };

/** سجل السيرفر، وفيه الرسائل التي كانت ستصل الهواتف */
export const MESSAGES_FILE = resolve(import.meta.dirname, "../.auth/messages.txt");

const messagesTo = (phone: string): string[] =>
  existsSync(MESSAGES_FILE)
    ? readFileSync(MESSAGES_FILE, "utf8")
        .split("\n")
        .filter((line) => line.startsWith(`[message to ${phone}]`))
    : [];

/** الرمز الذي وصل بعد ما يفعله ask */
export async function codeAfter(phone: string, ask: () => Promise<unknown>): Promise<string> {
  const before = messagesTo(phone).length;
  await ask();
  await expect.poll(() => messagesTo(phone).length).toBeGreaterThan(before);
  const code = /\d{6}/.exec(messagesTo(phone).at(-1)?.split("]")[1] ?? "")?.[0];
  if (!code) throw new Error(`no code for ${phone}`);
  return code;
}

export async function enter(page: Page, phone: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("رقم الموبايل").fill(phone);
  await page.getByLabel("كلمة السر").fill(PASSWORD);
  await page.getByRole("button", { name: "دخول" }).click();
}

/** يدخل من جهاز جديد: كلمته، ثم الرمز الذي وصل هاتفه */
export async function signIn(page: Page, phone: string): Promise<void> {
  const code = await codeAfter(phone, () => enter(page, phone));
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByRole("button", { name: "ادخل" }).click();
  await expect(page.getByRole("navigation", { name: "الأقسام" }).first()).toBeVisible();
}

/** أول مرة، أو نسي كلمته: رمز إلى هاتفه ثم كلمة يختارها. before ما يُفعل قبل الحفظ */
export async function firstTime(page: Page, phone: string, before = async () => {}) {
  await page.goto("/login");
  await page.getByRole("button", { name: "أول مرة، أو نسيت كلمة السر" }).click();
  await page.getByLabel("رقم الموبايل").fill(phone);
  const code = await codeAfter(phone, () =>
    page.getByRole("button", { name: "أرسل الرمز" }).click(),
  );
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByLabel("كلمة السر الجديدة").fill(PASSWORD);
  await before();
  await page.getByRole("button", { name: "احفظ وادخل" }).click();
  await expect(page.getByLabel("كلمة السر الجديدة")).toHaveCount(0);
}

/** قسم من القائمة على الحاسوب */
export const openSection = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "الأقسام" }).getByRole("link", { name }).first().click();

/** ما يعرفه السيرفر لمن دخل. من المتصفح نفسه، فاسم البوابة لا يعرفه غيره على هذا الجهاز */
export const own = <T>(page: Page, path: string): Promise<T> =>
  page.evaluate(async (at) => {
    const response = await fetch(at);
    if (!response.ok) throw new Error(`${at}: ${await response.text()}`);
    return response.json();
  }, `/api/merchant-app${path}`);
/** ومثله ما ينشئه. النص ملف يُرسل كما هو */
export const ownMake = <T>(page: Page, path: string, sent: object | string): Promise<T> =>
  page.evaluate(
    async ([at, body, type]) => {
      const response = await fetch(at, { method: "POST", headers: { "content-type": type }, body });
      if (!response.ok) throw new Error(`${at}: ${await response.text()}`);
      return response.json();
    },
    [
      `/api/merchant-app${path}`,
      typeof sent === "string" ? sent : JSON.stringify(sent),
      typeof sent === "string" ? "application/octet-stream" : "application/json",
    ] as const,
  );

/** ملف طلبات فيه سطران صحيحان، وهاتف ناقص، ومبلغ بالحروف */
export const ORDERS_FILE = [
  "الاسم,الهاتف,المحافظة,المنطقة,العنوان,المبلغ,البضاعة",
  "هدى سامي,07701230001,النجف,حي السلام,قرب المدرسة,45000,قميص",
  "سجى فاضل,07701230002,كربلاء,حي الزهراء,قرب المستشفى,60000,فستان",
  "علي حسن,0770123,النجف,حي السلام,قرب الجامع,30000,حذاء",
  "نور علي,07701230004,كربلاء,حي الزهراء,قرب الجسر,ثلاثون,حقيبة",
].join("\n");
