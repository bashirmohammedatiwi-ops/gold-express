/** نسخة قديمة من تطبيق الهاتف تُرد في كل مسار، ومن لا يرسل رقماً لا يعنيه هذا */
import { expect, test } from "vitest";
import { refuseOldApp } from "../src/http/app-build.ts";

type Request = Parameters<ReturnType<typeof refuseOldApp>>[0];
const ask = (url: string, build?: string) =>
  refuseOldApp({ APP_OLDEST: 3, APP_NEWEST: 5, APP_URL: undefined })({
    url,
    headers: { "x-app-build": build },
  } as unknown as Request);

test("القديمة تُرد، والمقبولة ولوحة التحكم تمران، وعنوان الجديدة يبقى مفتوحاً", async () => {
  await expect(ask("/api/courier-app/day", "2")).rejects.toMatchObject({ status: 426 });
  await expect(ask("/api/courier-app/day", "كلام")).rejects.toMatchObject({ status: 426 });
  await expect(ask("/api/courier-app/day", "3")).resolves.toBeUndefined();
  await expect(ask("/api/shipments")).resolves.toBeUndefined();
  await expect(ask("/api/health", "2")).resolves.toBeUndefined();
});
