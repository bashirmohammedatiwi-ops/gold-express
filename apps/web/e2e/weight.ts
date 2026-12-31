/**
 * وزن الصفحة على هاتف لم يفتحها من قبل: ما تحتاجه من برامج لتعمل، ومتى تصلح للاستعمال.
 * SLOW=1 يبطئ المعالج أربع مرات والشبكة إلى 3G، ويقيس كل صفحة ثلاث مرات.
 */
import { type CDPSession, expect, type Page } from "@playwright/test";

const SLOW = Boolean(process.env.SLOW);
/** «Fast 3G» كما في أدوات Chrome */
const FAST_3G = {
  ...{ offline: false, latency: 562.5 },
  ...{ downloadThroughput: (1.44 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 },
};

export interface Weight {
  path: string;
  /** كيلوبايت مضغوطة: برامج الصفحة نفسها، ثم كل ما نزل حتى هدأت الشبكة */
  scripts: number;
  all: number;
  /** كم طلباً حتى هدأت الشبكة، ومنها ما سأل سيرفرنا. كل واحد ينتظر دوره على شبكة الهاتف */
  requests: number;
  asks: number;
  /** ملي ثانية: ظهر العنوان، ثم هدأ المعالج بعد آخر ما جاء من السيرفر */
  shown: number;
  usable: number;
}

/** ما يصل من الشبكة بحجمه المضغوط */
async function meter(cdp: CDPSession) {
  const urls = new Map<string, string>();
  const asked: string[] = [];
  const bytes = new Map<string, number>();
  cdp.on("Network.responseReceived", ({ requestId, response }) =>
    urls.set(requestId, response.url),
  );
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    const url = urls.get(requestId);
    if (url) asked.push(url);
    if (url) bytes.set(url, (bytes.get(url) ?? 0) + encodedDataLength);
  });
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  return { bytes, asked };
}

export async function weigh(page: Page, path: string): Promise<Weight> {
  const cdp = await page.context().newCDPSession(page);
  const { bytes, asked } = await meter(cdp);
  if (SLOW) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.emulateNetworkConditions", FAST_3G);
  }
  await page.addInitScript(() => {
    const tasks: number[] = [];
    Object.assign(globalThis, { longTasks: tasks });
    new PerformanceObserver((list) => {
      for (const { startTime, duration } of list.getEntries()) tasks.push(startTime + duration);
    }).observe({ type: "longtask", buffered: true });
  });
  // ما في الصفحة نفسها من برامج. ما يُجلب بعدها استعداداً لصفحة أخرى لا يُحسب عليها
  const html = await (await page.goto(path))?.text();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
  const shown = await page.evaluate(() => performance.now());
  await page.waitForLoadState("networkidle");
  const usable = await page.evaluate(() => {
    const { longTasks } = globalThis as unknown as { longTasks: number[] };
    const answers = performance
      .getEntriesByType("resource")
      .filter(({ name }) => new URL(name).pathname.startsWith("/api/"))
      .map((entry) => (entry as PerformanceResourceTiming).responseEnd);
    return Math.max(0, ...longTasks, ...answers);
  });
  const own = new Set([...(html ?? "").matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]));
  const kb = (isIt: (url: string) => boolean) =>
    Math.round([...bytes].reduce((sum, [url, size]) => sum + (isIt(url) ? size : 0), 0) / 1024);
  await cdp.detach();
  return {
    path,
    scripts: kb((url) => own.has(new URL(url).pathname) || own.has(url)),
    all: kb(() => true),
    requests: asked.length,
    asks: asked.filter((url) => new URL(url).pathname.startsWith("/api/")).length,
    ...{ shown: Math.round(shown), usable: Math.round(Math.max(shown, usable)) },
  };
}

/** كل صفحة في متصفح لم يفتح شيئاً قبلها. المعتاد من ثلاث مرات إذا قسنا الوقت */
export async function weighAll(
  newPage: () => Promise<Page>,
  paths: string[],
  most: number,
): Promise<void> {
  const weights: Weight[] = [];
  for (const path of paths) {
    const times: Weight[] = [];
    for (let i = 0; i < (SLOW ? 3 : 1); i++) {
      const page = await newPage();
      times.push(await weigh(page, path));
      await page.close();
    }
    const middle = times.toSorted((a, b) => a.usable - b.usable)[Math.floor(times.length / 2)];
    if (middle) weights.push(middle);
  }
  console.log(
    "| الصفحة | برامجها (ك.ب) | كل ما نزل (ك.ب) | طلبات | منها للسيرفر | ظهرت (م.ث) | صلحت (م.ث) |",
  );
  for (const { path, scripts, all, requests, asks, shown, usable } of weights.toSorted(
    (a, b) => b.scripts - a.scripts,
  ))
    console.log(`| ${path} | ${scripts} | ${all} | ${requests} | ${asks} | ${shown} | ${usable} |`);
  for (const { path, scripts } of weights) expect.soft(scripts, path).toBeLessThan(most);
}
