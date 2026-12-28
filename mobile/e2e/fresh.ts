/** كل اختبار يبدأ ولا هاتف مفتوح قبله. الهاتف المفتوح يرسم ويسأل السيرفر، وعشرات منها تبطئ جهاز GitHub حتى تضيع الكتابة */
import { test as base } from "@playwright/test";

export const test = base.extend<{ closesPhones: undefined }>({
  closesPhones: [
    async ({ browser }, use) => {
      await use(undefined);
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});
