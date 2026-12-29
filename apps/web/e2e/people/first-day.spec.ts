/**
 * «يومك الأول»: دليل كل عمل في رئيسيته. دور جديد بلا دليل، أو سطر يرسل إلى شاشة ليست له، يوقفه هذا.
 * راجع features/help/first-day.ts
 */
import { CARRIER_USER_JOB_CODES, DEFAULT_ROLES, JOBS, MEMBER_JOBS, type Me } from "@dahab/shared";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { closedAt as closedToCarrier } from "../../src/features/carrier-portal/shell/nav.ts";
import {
  CARRIER_FIRST_DAY,
  type FirstDay,
  MEMBER_FIRST_DAY,
  STAFF_FIRST_DAY,
} from "../../src/features/help/first-day.ts";
import { helpAt } from "../../src/features/help/screens.ts";
import type { MemberNow } from "../../src/features/portal/queries.ts";
import { closedAt as closedToMember } from "../../src/features/portal/shell/nav.ts";
import { closedTo } from "../../src/lib/nav.ts";
import { ADMIN, CASHIER, MANAGER, shotAll } from "../helpers.ts";

const MOST = 6;
const hrefsOf = (steps: FirstDay) => steps.flatMap(({ href }) => (href ? [href] : []));

test("لكل عمل دليل من ستة أسطر على الأكثر، وكل رابط فيه لشاشة من عمله", () => {
  const wrong: string[] = [];
  const check = (who: string, steps: FirstDay | undefined, isClosed: (href: string) => boolean) => {
    if (!steps?.length || steps.length > MOST) wrong.push(`${who}: ${steps?.length ?? 0}`);
    for (const href of hrefsOf(steps ?? [])) if (isClosed(href)) wrong.push(`${who}: ${href}`);
  };
  // المندوب يعمل في تطبيقه، ولا يدخل لوحة التحكم
  for (const role of DEFAULT_ROLES.filter(({ key }) => key !== "courier")) {
    for (const scope of role.scopes) {
      const me = { permissions: [...role.permissions], scope } as Me["user"];
      check(role.key, STAFF_FIRST_DAY[role.key], (href) => !helpAt(href) || !!closedTo(me, href));
    }
  }
  for (const job of MEMBER_JOBS) {
    const me = { job, powers: [...JOBS[job].optional], isPartner: false } as Partial<MemberNow>;
    check(job, MEMBER_FIRST_DAY[job], (href) => !!closedToMember(me as MemberNow, href));
  }
  for (const job of CARRIER_USER_JOB_CODES) {
    check(job, CARRIER_FIRST_DAY[job], (href) => !!closedToCarrier({ job }, href));
  }
  expect(wrong).toEqual([]);
});

const open = async (browser: Browser, storageState: string): Promise<Page> => {
  const page = await (await browser.newContext({ storageState })).newPage();
  await page.goto("/");
  return page;
};

test("يفتحه من رئيسيته، ويذهب من سطره إلى الشاشة", async ({ browser }) => {
  for (const [session, line] of [
    [ADMIN.session, "أضف من سيعمل على النظام"],
    [MANAGER.session, "اختر أي مندوب يأخذ كل منطقة"],
    [CASHIER.session, "سجّل كل مصروف في وقته"],
  ] as const) {
    const page = await open(browser, session);
    await page.getByRole("button", { name: "يومك الأول" }).click();
    const guide = page.getByRole("dialog", { name: "يومك الأول" });
    await expect(guide.getByRole("listitem").first()).toBeVisible();
    if (session === MANAGER.session) await shotAll(page, "first-day");
    const link = guide.getByRole("link", { name: line });
    const href = await link.getAttribute("href");
    await link.click();
    await page.waitForURL(`**${href}`);
    await expect(guide).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("ليست من صلاحيتك")).toHaveCount(0);
  }
});
