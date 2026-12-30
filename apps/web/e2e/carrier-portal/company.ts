import type { Page } from "@playwright/test";

/** «درب النخيل» في بيانات التجربة تعمل من بوابتها، راجع apps/api/src/cli/demo/carrier-portal-scene.ts */
export const COMPANY = "درب النخيل";
export const BOSS = { phone: "07829000021", session: "e2e/.auth/carrier-boss.json" };
export const WORKER = { phone: "07829000022", session: "e2e/.auth/carrier-worker.json" };

/** لوحة الموظفين على المنفذ نفسه باسم آخر */
export const staffSite = (baseURL: string | undefined) => (baseURL ?? "").replace("carriers.", "");

/** ما يعرفه السيرفر لمن دخل. من المتصفح نفسه، فاسم البوابة لا يعرفه غيره على هذا الجهاز */
export const own = <T>(page: Page, path: string): Promise<T> =>
  page.evaluate(async (at) => {
    const response = await fetch(at);
    if (!response.ok) throw new Error(`${at}: ${await response.text()}`);
    return response.json();
  }, `/api/carrier-app${path}`);
