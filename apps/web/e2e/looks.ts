import { expect, type Page } from "@playwright/test";
import { shot } from "./helpers.ts";

/** تُفحص كل صفحة بها: حاسوب، وليل، وهاتف ضيق */
export const LOOKS = [
  { look: "desktop", width: 1440, height: 900, theme: "light" },
  { look: "night", width: 1440, height: 900, theme: "dark" },
  { look: "phone", width: 360, height: 780, theme: "light" },
];

interface Pages {
  /** تُفتح بعنوانها، أو بعنوان يُسأل عنه أولاً */
  pages: Record<string, string | ((page: Page) => Promise<string>)>;
  /** يُفتح أول صف فيها */
  lists?: Record<string, string>;
}

/** كل صفحة بلا تمرير أفقي ولا خطأ في المتصفح، ولها عنوان. also ما تفحصه البوابة فوق ذلك */
export async function lookAt(
  page: Page,
  { look, width, height, theme }: (typeof LOOKS)[number],
  { pages, lists = {} }: Pages,
  also?: (page: Page, name: string) => Promise<void>,
): Promise<void> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
  await page.setViewportSize({ width, height });
  const check = async (name: string) => {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect.soft(overflow, name).toBe(0);
    expect.soft(errors, name).toEqual([]);
    await also?.(page, name);
    await shot(page, name, true);
  };
  for (const [name, path] of Object.entries(pages)) {
    await page.goto(typeof path === "string" ? path : await path(page));
    await check(`${look}-${name}`);
  }
  for (const [list, name] of Object.entries(lists)) {
    await page.goto(list);
    await page.locator(`tbody a[href^="${list}/"], main li a[href^="${list}/"]`).first().click();
    await page.waitForURL(`**${list}/*`);
    await check(`${look}-${name}`);
  }
}
