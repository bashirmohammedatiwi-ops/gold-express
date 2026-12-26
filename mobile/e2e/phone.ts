/** هاتف في يد شخص: يفتح التطبيق، ويقرأ ما وصله من رموز */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  expect,
  type Page,
} from "@playwright/test";

/** السيرفر التجريبي يطبع الرسائل بدل إرسالها */
export const MESSAGES_FILE = resolve("test-results/messages.log");
/** راجع apps/api/src/cli/demo/merchant-teams.ts */
export const OWNER = "07821000030";
export const STORE_MANAGER = "07700000021";
export const ORDER_ENTRY = "07700000022";
export const PACKER = "07700000023";
export const ACCOUNTANT = "07700000024";
export const CUSTOMER_SERVICE = "07700000025";
/** راجع apps/api/src/cli/demo/courier-scene.ts */
export const COURIER = "07700000011";
const SUPPORT = "07700000010";
const PASSWORD = "dahab-demo-2026";

/** شحنة في المخزن باسم زبونها. لكل اختبار زبون، فلا يفتح واحد ما غيّره غيره */
export const storedFor = (name: string) => new RegExp(`${name}[\\s\\S]*في المخزن`);

const codesTo = (phone: string): string[] =>
  readFileSync(MESSAGES_FILE, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`[message to ${phone}]`))
    .map((line) => line.slice(line.indexOf("]")).match(/\d{6}/)?.[0] ?? "");

/** آخر رمز استلام وصل زبوناً، ليقرأه للمندوب */
export const deliveryCode = (): string =>
  readFileSync(MESSAGES_FILE, "utf8")
    .match(/\d{4}(?= رمز استلام)/g)
    ?.at(-1) ?? "";

const API = "http://localhost:4100/api";
/** تقرأ المتابعة طلب المندوب لصاحب المتجر، فيقول لها الرمز الذي وصله */
export async function merchantAgrees(request: APIRequestContext, number: string): Promise<void> {
  const must = async (path: string, data?: object) => {
    const url = `${API}${path}`;
    const response = await (data ? request.post(url, { data }) : request.get(url));
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  await must("/auth/login", { phone: SUPPORT, password: PASSWORD });
  const { items } = await must(`/shipments/${number}/amounts`);
  await must(`/amounts/${items[0].id}/code`, {});
  const code = readFileSync(MESSAGES_FILE, "utf8")
    .match(/\d{6}(?= رمز موافقتك)/g)
    ?.at(-1);
  await must(`/amounts/${items[0].id}/confirm`, { code });
}

type Session = Awaited<ReturnType<BrowserContext["storageState"]>>;
const known = new Map<string, Session>();

export class Phone {
  readonly page: Page;
  readonly number: string;
  #read = 0;

  constructor(page: Page, number: string) {
    this.page = page;
    this.number = number;
    this.#read = codesTo(number).length;
  }

  static async open(browser: Browser, number: string, address = "/"): Promise<Phone> {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(address);
    return new Phone(page, number);
  }

  /** جهاز عُرف في اختبار سابق، فلا يستنفد رموز صاحبه */
  static async signedIn(browser: Browser, number: string): Promise<Phone> {
    const storageState = known.get(number);
    if (storageState) {
      const page = await (await browser.newContext({ storageState })).newPage();
      await page.goto("/");
      return new Phone(page, number);
    }
    const phone = await Phone.open(browser, number);
    await phone.signIn();
    await expect(phone.page.getByRole("button", { name: "حسابي" }).first()).toBeVisible();
    known.set(number, await phone.page.context().storageState());
    return phone;
  }

  /** الرمز الذي وصل بعد آخر رمز قُرئ */
  async nextCode(): Promise<string> {
    await expect.poll(() => codesTo(this.number).length).toBeGreaterThan(this.#read);
    const codes = codesTo(this.number);
    this.#read = codes.length;
    return codes.at(-1) ?? "";
  }

  /**
   * حقول Flutter تأخذ ما يُكتب بلوحة المفاتيح، لا ما يوضع فيها. والكتابة أسرع من إصبع،
   * فتسبق أحياناً وصل الحقل بلوحة المفاتيح، فتُعاد حتى يكون فيه ما كُتب
   */
  async write(label: string | RegExp, text: string): Promise<void> {
    const field = this.page.getByLabel(label, { exact: true });
    await expect(async () => {
      await field.click();
      await expect(field).toBeFocused();
      await this.page.keyboard.press("ControlOrMeta+a");
      await this.page.keyboard.type(text);
      expect((await field.inputValue()).replaceAll(",", "")).toBe(text);
    }).toPass({ timeout: 10_000 });
  }

  tap = (name: string | RegExp) => this.page.getByRole("button", { name }).first().click();
  /** عنوان الشاشة في نسخة المتصفح يغطي طرف الزر، ولا يمنع إصبعاً */
  back = () => this.page.getByRole("button", { name: "رجوع" }).first().click({ force: true });
  sees = (text: string | RegExp) => expect(this.page.getByText(text).first()).toBeVisible();

  /** الرقم وكلمة السر */
  async enter(): Promise<void> {
    await this.write("رقم الموبايل", this.number);
    await this.write("كلمة السر", PASSWORD);
    await this.tap("دخول");
  }

  async signIn(): Promise<void> {
    await this.enter();
    await this.sees("هذا جهاز جديد");
    await this.write("الرمز", await this.nextCode());
    await this.tap("تأكيد");
  }

  /** أول مرة: يثبت هاتفه ويختار كلمة سره */
  async signUp(): Promise<void> {
    await this.tap(/أول مرة/);
    await this.write("رقم الموبايل", this.number);
    await this.tap("أرسل الرمز");
    await this.sees(/وصله رمز الآن/);
    await this.write("الرمز", await this.nextCode());
    await this.write("كلمة السر الجديدة", "a-new-word-2026");
    await this.tap("احفظ وادخل");
  }

  /** المتصفح يفتح اختيار ملف مكان الكاميرا */
  async choosesPhoto(button: string, file: string): Promise<void> {
    const choosing = this.page.waitForEvent("filechooser");
    await this.tap(button);
    await (await choosing).setFiles(resolve("photos", file));
  }

  /** صورة للمراجعة، عند التشغيل مع SHOTS=مجلد */
  async shot(name: string): Promise<void> {
    if (!process.env.SHOTS) return;
    await this.page.waitForTimeout(400);
    await this.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  }
}
