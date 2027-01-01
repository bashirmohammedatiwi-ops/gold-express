/** هاتف في يد شخص: يفتح التطبيق، ويقرأ ما وصله من رموز */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";
import bwipjs from "bwip-js/node";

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
/** معه شحنتان، ويعمل الآخر تحته في اختبار «مندوبون يعملون معي» */
export const MAIN_COURIER = "07790009002";
export const HELPER = "07790009001";
/** سلّم في أيام سابقة */
export const OLD_COURIER = "07700000006";
/** له حساب عندنا، وتطلب منصة أن تعمل باسمه. راجع apps/api/src/cli/demo/partner-scene.ts */
export const ASKED_BY_PARTNER = "07821000031";
/** تاجر في الفرع نفسه لم يربط شيئاً بعد. راجع apps/api/src/cli/demo/catalog.ts */
export const UNLINKED_OWNER = "07821000032";
export const PASSWORD = "dahab-demo-2026";

/** طلب في المخزن باسم زبونه. لكل اختبار زبون، فلا يفتح واحد ما غيّره غيره */
export const storedFor = (name: string) => new RegExp(`^(?=.*${name})(?=.*في مخزننا)`, "s");
export const SHIPMENT_SEARCH = "اسم الزبون أو هاتفه أو رقم الوصل";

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

/** أين يقف حامل الهاتف */
export const HERE = { latitude: 32.02, longitude: 44.33 };

const isAllSelected = (field: Element): boolean => {
  const { value, selectionStart, selectionEnd } = field as HTMLInputElement;
  return selectionStart === 0 && selectionEnd === value.length;
};

type Session = Awaited<ReturnType<BrowserContext["storageState"]>>;
const known = new Map<string, Session>();

/** أطول من انتقال شاشة إلى شاشة */
const STILL_MS = 400;

export class Phone {
  readonly page: Page;
  readonly number: string;
  #read = 0;

  constructor(page: Page, number: string) {
    this.page = page;
    this.number = number;
    this.#read = codesTo(number).length;
  }

  static async open(
    browser: Browser,
    number: string,
    address = "/",
    { hasCamera = false } = {},
  ): Promise<Phone> {
    const context = await browser.newContext({ geolocation: HERE, permissions: ["geolocation"] });
    const phone = new Phone(await context.newPage(), number);
    if (hasCamera) await phone.#pointsAtLabels();
    await phone.page.goto(address);
    return phone;
  }

  /** جهاز عُرف في اختبار سابق، فلا يستنفد رموز صاحبه */
  static async signedIn(
    browser: Browser,
    number: string,
    { hasCamera = false } = {},
  ): Promise<Phone> {
    const storageState = known.get(number);
    if (storageState) {
      const page = await (await browser.newContext({ storageState })).newPage();
      const phone = new Phone(page, number);
      if (hasCamera) await phone.#pointsAtLabels();
      await page.goto("/");
      return phone;
    }
    const phone = await Phone.open(browser, number, "/", { hasCamera });
    await phone.signIn();
    await expect(phone.page.getByRole("button", { name: "المزيد" }).first()).toBeVisible();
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
    await this.page.waitForTimeout(STILL_MS);
    const field = this.page.getByLabel(label, { exact: true });
    // خانة تحت الشاشة: تنزل إليها وتقف أولاً، وإلا كُتب في خانة مرت من تحت الإصبع
    await field.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(STILL_MS);
    await expect(async () => {
      await field.click();
      await expect(field).toBeFocused();
      await this.page.keyboard.press("ControlOrMeta+a");
      // رقم كامل يُضاف إليه رقم ينقل الشاشة، فلا يبقى حقل نعيد فيه
      expect(await field.evaluate(isAllSelected)).toBe(true);
      await this.page.keyboard.type(text);
      // ما لم يصل Flutter يمسحه من الحقل بعد لحظة
      await this.page.waitForTimeout(100);
      expect((await field.inputValue()).replaceAll(",", "")).toBe(text);
    }).toPass({ timeout: 10_000 });
  }

  /** الرقم الأخير ينقل الشاشة وحدها، فلا يبقى الحقل ليُقرأ ما فيه */
  async writeToNext(label: string, digits: string): Promise<void> {
    await this.write(label, digits.slice(0, -1));
    await this.page.keyboard.type(digits.slice(-1));
  }

  /** لوحة الأرقام على الشاشة تأخذ أزرار الحاسبة، ولا حقل يُضغط قبلها */
  async typesOnPad(digits: string): Promise<void> {
    await expect(this.page.getByRole("button", { name: "امسح رقماً" })).toBeVisible();
    await this.page.keyboard.type(digits);
  }

  async pastesMessage(message: string): Promise<void> {
    await this.tap("ألصق رسالة الزبون");
    await this.write("رسالة الزبون", message);
    await this.tap("املأ الطلب منها");
  }

  /** السحب كما يراه الإصبع، لا كما يضغطه قارئ الشاشة */
  async slideOf(
    name: RegExp,
  ): Promise<{ touch: () => Promise<void>; drag: (part?: number) => Promise<void> }> {
    const line = await this.page.getByRole("button", { name }).first().boundingBox();
    if (!line) throw new Error("no slide on the screen");
    const { mouse } = this.page;
    const knob = { x: line.x + line.width - 38, y: line.y + 14 };
    return {
      touch: () => mouse.click(knob.x, knob.y),
      drag: async (part = 1) => {
        await mouse.move(knob.x, knob.y);
        await mouse.down();
        await mouse.move(knob.x - (line.width - 76) * part, knob.y, { steps: 12 });
        await mouse.up();
      },
    };
  }

  /** نبحث باسمه لأن البطاقات البعيدة لا تُنشأ قبل الوصول إليها بالتمرير */
  async openStoredOrder(name: string): Promise<void> {
    await this.opensTab("الطلبات");
    await this.write(SHIPMENT_SEARCH, name);
    await this.tap(storedFor(name));
  }

  /** إصبع ينتظر حتى تقف الشاشة. بلا هذا تقع الضغطة على شاشة تتبدل فتضيع */
  async tap(name: string | RegExp): Promise<void> {
    await this.page.waitForTimeout(STILL_MS);
    await this.page.getByRole("button", { name }).first().click();
  }

  /** قسم من أسفل الشاشة، ومعه عدده إن كان فيه. اسمه كاملاً، فلا يُفتح «اختصارات الرئيسية» مكان «الرئيسية» */
  async opensTab(name: string): Promise<void> {
    await this.page.waitForTimeout(STILL_MS);
    await this.page
      .getByRole("button", { name: new RegExp(`^(\\d+ )?${name}$`) })
      .last()
      .click();
  }

  /** ما في الخانة لا يصل المتصفح قبل أن تُضغط */
  async finds(text: string, label: string): Promise<void> {
    const field = this.page.getByLabel(label, { exact: true });
    await field.scrollIntoViewIfNeeded();
    await expect(async () => {
      await field.click();
      await expect(field).toHaveValue(text, { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  }

  /** عنوان الشاشة في نسخة المتصفح يغطي طرف الزر، ولا يمنع إصبعاً */
  async back(): Promise<void> {
    await this.page.waitForTimeout(STILL_MS);
    await this.page.getByRole("button", { name: "رجوع" }).first().click({ force: true });
  }

  /** نص معه زر يجمعه Flutter في اسم مجموعته */
  sees = (text: string | RegExp) =>
    expect(
      this.page
        .getByText(text)
        .or(this.page.getByRole("group", { name: text }))
        .first(),
    ).toBeVisible();

  /** الرقم وكلمة السر */
  async enter(password = PASSWORD): Promise<void> {
    await this.write("رقم الموبايل", this.number);
    await this.write("كلمة السر", password);
    await this.tap("دخول");
  }

  async signIn(): Promise<void> {
    await this.enter();
    await this.sees("هذا الجهاز جديد على حسابك");
    await this.writeToNext("الرمز", await this.nextCode());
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
  async choosesPhoto(button: string | RegExp, file: string): Promise<void> {
    const choosing = this.page.waitForEvent("filechooser");
    await this.tap(button);
    const buffer = await this.#shotOf(resolve("photos", file));
    await (await choosing).setFiles({ name: file, mimeType: "image/jpeg", buffer });
  }

  /** السيرفر يرفض الصورة نفسها مرتين، فكل لقطة فيها نقطة بلون آخر */
  async #shotOf(path: string): Promise<Buffer> {
    const taken = await this.page.evaluate(
      async (content) => {
        const image = await createImageBitmap(await (await fetch(content)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const paper = canvas.getContext("2d");
        paper?.drawImage(image, 0, 0);
        if (paper) paper.fillStyle = `hsl(${Math.random() * 360} 80% 50%)`;
        paper?.fillRect(0, 0, 24, 24);
        const bytes = await (await canvas.convertToBlob({ type: "image/jpeg" })).arrayBuffer();
        return Array.from(new Uint8Array(bytes));
      },
      `data:image/jpeg;base64,${readFileSync(path, "base64")}`,
    );
    return Buffer.from(taken);
  }

  /** كاميرا الهاتف ترى ما نضعه أمامها. قارئ الملصقات الحقيقي هو من يقرأه */
  async #pointsAtLabels(): Promise<void> {
    // القارئ من خادمنا وحده، ولو حُجبت خوادم غيرنا
    await this.page.route(/jsdelivr\.net|unpkg\.com/, (route) => route.abort());
    await this.page.addInitScript(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
      const pen = canvas.getContext("2d");
      const label = new Image();
      setInterval(() => {
        if (!pen) return;
        pen.fillStyle = "#b98d5c";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        if (!label.src) return;
        pen.fillStyle = "white";
        pen.fillRect(180, 200, 920, 320);
        if (label.dataset.format === "qrcode") pen.drawImage(label, 535, 255, 210, 210);
        else pen.drawImage(label, 240, 260, 800, 200);
      }, 100);
      Object.assign(window, {
        showLabel: (svg: string, format: string) => {
          label.dataset.format = format;
          label.src = svg;
        },
      });
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
    });
  }

  /** ملصقنا نفسه، كما تطبعه الطابعة */
  async seesLabel(number: string, format: "code128" | "qrcode" = "code128"): Promise<void> {
    const svg = bwipjs.toSVG({
      bcid: format,
      text: number,
      ...(format === "code128" ? { height: 14, includetext: false } : {}),
    });
    const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    await this.page.evaluate(
      ({ source, format }) => {
        (window as unknown as { showLabel: (svg: string, format: string) => void }).showLabel(
          source,
          format,
        );
      },
      { source, format },
    );
  }

  /** صورة للمراجعة، عند التشغيل مع SHOTS=مجلد */
  async shot(name: string): Promise<void> {
    if (!process.env.SHOTS) return;
    await this.page.waitForTimeout(STILL_MS);
    await this.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  }
}
