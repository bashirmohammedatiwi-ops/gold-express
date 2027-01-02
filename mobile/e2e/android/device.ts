/** هاتف أندرويد حقيقي أو افتراضي موصول بـadb: يقرأ شاشته كما يقرؤها قارئ الشاشة، ويضغط كما يضغط إصبع */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { expect } from "@playwright/test";

type Box = { left: number; top: number; right: number; bottom: number };
type Shown = Box & { words: string; kind: string; id: string; isFocused: boolean };

const adb = (...args: string[]): Buffer =>
  execFileSync("adb", args, { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const shell = (...args: string[]): string => adb("shell", ...args).toString();

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (text: string): string =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (whole, code, name) =>
    code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? whole),
  );

const middle = ({ left, top, right, bottom }: Box) => ({
  x: Math.round((left + right) / 2),
  y: Math.round((top + bottom) / 2),
});

/** زر «السماح» في نافذة أندرويد، باسمه في كل إصدار منه */
const ALLOW = /:id\/permission_allow(_foreground_only)?_button$/;
/** ما تسأله كاميرا الهاتف أول مرة تُفتح: نافذة أندرويد، ثم صفحة منها */
const isQuestion = ({ id, words }: Shown): boolean =>
  /:id\/permission_deny(_and_dont_ask_again)?_button$/.test(id) || /^next$/i.test(words);
/** شاشة أندرويد الأولى تتأخر على جهاز مشغول، فتغطي نافذتها تطبيقنا. وتوقف تطبيقنا نفسه يبقى خطأ */
const LAUNCHER_IS_LATE = /^(Quickstep|Pixel Launcher|System UI) isn't responding$/;
/** أسماء ما في كاميرا أندرويد */
const IN_CAMERA = /^com\.android\.camera2:id\//;
/** الالتقاط ثم القبول فيها */
const SHUTTER = /:id\/shutter_button$/;
const KEEP_PHOTO = /:id\/done_button$/;

const wordsOf = (shown: Shown[]): string =>
  shown
    .map(({ words }) => words)
    .filter(Boolean)
    .join(" | ");

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class AndroidPhone {
  readonly #app: string;
  readonly #density: number;

  constructor(app: string) {
    this.#app = app;
    this.#density = Number(shell("wm", "density").match(/\d+(?=\s*$)/)?.[0]) / 160;
  }

  /** بلا بيانات سابقة ولا أذونات */
  forget = () => shell("pm", "clear", this.#app);
  open = () => shell("monkey", "-p", this.#app, "-c", "android.intent.category.LAUNCHER", "1");
  /** كما يفعل أندرويد عندما تضيق ذاكرته */
  kill = () => shell("am", "force-stop", this.#app);
  back = () => shell("input", "keyevent", "BACK");
  standsAt = (lat: number, lng: number) => adb("emu", "geo", "fix", `${lng}`, `${lat}`);

  setOnline(isOnline: boolean): void {
    for (const network of ["wifi", "data"]) shell("svc", network, isOnline ? "enable" : "disable");
  }

  /** الشاشة التي تتحرك لا تُقرأ، فتُعاد القراءة */
  #read(): Shown[] {
    const page = shell(
      "uiautomator dump /data/local/tmp/screen.xml >&2 && cat /data/local/tmp/screen.xml",
    );
    const shown = [...page.matchAll(/<node [^>]*>/g)].map(([node]) => {
      const of = (name: string) => plain(node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "");
      const [left = 0, top = 0, right = 0, bottom = 0] = (of("bounds").match(/\d+/g) ?? []).map(
        Number,
      );
      const words = [of("text"), of("content-desc")].filter(Boolean).join("\n");
      return {
        left,
        top,
        right,
        bottom,
        words,
        kind: of("class"),
        id: of("resource-id"),
        isFocused: of("focused") === "true",
      };
    });
    const isCovered = shown.some(({ words }) => LAUNCHER_IS_LATE.test(words));
    const patience = isCovered && shown.find(({ words }) => words === "Wait");
    if (patience) this.#press(patience);
    return shown;
  }

  async #wait(what: string, find: (shown: Shown[]) => Shown | undefined, timeout = 30_000) {
    let found: Shown | undefined;
    let last = "";
    await expect(() => {
      const shown = this.#read();
      last = wordsOf(shown);
      found = find(shown);
      expect(found, `${what} is not on the screen: ${last}`).toBeDefined();
    }).toPass({ timeout, intervals: [300] });
    if (!found) throw new Error(`${what} is not on the screen: ${last}`);
    return found;
  }

  #named = (name: string | RegExp, timeout?: number) =>
    this.#wait(
      `${name}`,
      (shown) => {
        const lines = (words: string) => [words, ...words.split("\n")];
        return shown.findLast(({ words }) =>
          lines(words).some((line) => (typeof name === "string" ? line === name : name.test(line))),
        );
      },
      timeout,
    );

  #press(box: Box): void {
    const { x, y } = middle(box);
    shell("input", "tap", `${x}`, `${y}`);
  }

  sees = async (name: string | RegExp, timeout?: number): Promise<void> => {
    await this.#named(name, timeout);
  };
  /** على الشاشة التي ظهرت الآن */
  lacks = (words: RegExp): void => expect(wordsOf(this.#read())).not.toMatch(words);
  /** إصبع ينتظر حتى تقف الشاشة. بلا هذا تقع الضغطة على مكان الاسم قبل أن ينتقل */
  async tap(name: string | RegExp): Promise<void> {
    let box = await this.#named(name);
    await expect(async () => {
      const before = middle(box);
      box = await this.#named(name);
      expect(middle(box)).toEqual(before);
    }).toPass({ timeout: 30_000, intervals: [0] });
    this.#press(box);
  }

  /** الحقل بترتيبه في الشاشة، لأن أندرويد لا يخبر adb باسم الحقل الفارغ */
  async write(order: number, text: string): Promise<void> {
    const field = (shown: Shown[]) =>
      shown.filter(({ kind }) => kind.endsWith("EditText")).at(order - 1);
    // لوحة المفاتيح تصعد وتنقل الحقول، فقد تقع الضغطة على مكانه القديم
    await expect(async () => {
      this.#press(await this.#wait(`field ${order}`, field));
      await wait(1000);
      expect(field(this.#read())?.isFocused).toBe(true);
    }).toPass({ timeout: 40_000 });
    shell("input", "text", text);
    await wait(500);
  }

  /** من اليمين إلى اليسار، كما يسحب المندوب */
  async slide(name: string | RegExp): Promise<void> {
    const line = await this.#named(name);
    const knob = Math.round(38 * this.#density);
    const { y } = middle(line);
    const [from, to] = [line.right - knob, line.left + knob];
    shell("input", "swipe", `${from}`, `${y}`, `${to}`, `${y}`, "700");
  }

  allows = async (): Promise<void> =>
    this.#press(await this.#wait(`${ALLOW}`, (shown) => shown.find(({ id }) => ALLOW.test(id))));

  /** بعد أسئلتها تنسى كاميرا الهاتف من فتحها ولا ترجع الصورة إليه، فيُجاب عنها قبل أن نحتاجها */
  async readiesCamera(): Promise<void> {
    shell("am", "start", "-a", "android.media.action.IMAGE_CAPTURE");
    let quiet = 0;
    await expect(() => {
      const shown = this.#read();
      const question = shown.find(isQuestion);
      if (question) this.#press(question);
      quiet = !question && shown.some(({ id }) => SHUTTER.test(id)) ? quiet + 1 : 0;
      // السؤال قد يظهر بعد الزر بلحظة
      expect(quiet, `the camera is not ready: ${wordsOf(shown)}`).toBe(2);
    }).toPass({ timeout: 90_000, intervals: [2000] });
    shell("am", "force-stop", "com.android.camera2");
  }

  /**
   * لا تلتقط قبل أن تجهز، فيُعاد الضغط حتى ترجع الصورة إلى تطبيقنا وتُغلق الكاميرا. الزران في مكان
   * واحد، فضغطة التقاط متأخرة قد تقع على القبول، ولا يُرى زره.
   */
  async takesPhoto(): Promise<void> {
    let hasPressed = false;
    await expect(async () => {
      const shown = this.#read();
      const next =
        shown.find(({ id }) => KEEP_PHOTO.test(id)) ?? shown.find(({ id }) => SHUTTER.test(id));
      if (next) this.#press(next);
      hasPressed ||= next !== undefined;
      const isOpen = shown.length === 0 || shown.some(({ id }) => IN_CAMERA.test(id));
      expect(hasPressed && !isOpen, `the camera is still open: ${wordsOf(shown)}`).toBe(true);
    }).toPass({ timeout: 60_000, intervals: [3000] });
  }

  /** صورة الكاميرا نفسها، لا مكانها الداكن قبل أن تعمل: ألوان كثيرة في سطر واحد من وسطها */
  async seesThroughCamera(): Promise<void> {
    await expect
      .poll(
        () => {
          const screen = adb("exec-out", "screencap");
          const [width, height] = [screen.readUInt32LE(0), screen.readUInt32LE(4)];
          const start = screen.length - width * height * 4;
          const row = start + Math.round(height * 0.4) * width * 4;
          const colors = Array.from({ length: width }, (_, at) =>
            screen.readUInt32LE(row + at * 4),
          );
          return new Set(colors).size;
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(40);
  }

  /** صورة للمراجعة، عند التشغيل مع SHOTS=مجلد */
  shot(name: string): void {
    if (process.env.SHOTS) {
      writeFileSync(`${process.env.SHOTS}/${name}.png`, adb("exec-out", "screencap", "-p"));
    }
  }
}
