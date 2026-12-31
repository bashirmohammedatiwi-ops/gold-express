/**
 * يقيس الشاشات الأساسية والمسح على القاعدة التي ملأها fill.ts: pnpm --filter @dahab/api bench
 * يمر كل طلب من السيرفر كاملاً: الجلسة والصلاحية والعزل ثم القاعدة.
 * قسم وحده أو أقسام: bench pages doors
 */
import { measureAdvances } from "./advances.ts";
import { measureDoors } from "./doors.ts";
import { measureHandovers } from "./handovers.ts";
import { closeAll, owner, results } from "./harness.ts";
import { measureLink } from "./link.ts";
import { measureMerchantApp } from "./merchant-app.ts";
import { measureMoney } from "./money.ts";
import { measureMoneyReports } from "./money-reports.ts";
import { measureOffice } from "./office.ts";
import { measurePages } from "./pages.ts";
import { measurePartners } from "./partners.ts";
import { measureProblems } from "./problems.ts";
import { measureScanning } from "./scanning.ts";
import { measureScreens } from "./screens.ts";
import { measureTracking } from "./tracking.ts";

const SECTIONS = {
  screens: measureScreens,
  pages: measurePages,
  doors: measureDoors,
  "merchant-app": measureMerchantApp,
  money: measureMoney,
  "money-reports": measureMoneyReports,
  office: measureOffice,
  problems: measureProblems,
  advances: measureAdvances,
  handovers: measureHandovers,
  link: measureLink,
  partners: measurePartners,
  tracking: measureTracking,
  scanning: measureScanning,
};
const wanted = process.argv.slice(2);
for (const [name, run] of Object.entries(SECTIONS))
  if (wanted.length === 0 || wanted.includes(name)) await run();

const { rows: size } = await owner.query<Record<string, string>>(
  `select (select count(*) from shipments) as shipments,
     (select count(*) from shipment_events) as events,
     (select count(*) from ledger_lines) as ledger,
     pg_size_pretty(pg_database_size(current_database())) as bytes`,
);
await closeAll();

console.log(size[0]);
console.log("| ما قسناه | المعتاد (م.ث) | الأبطأ 5% (م.ث) | الهدف (م.ث) |\n|---|---|---|---|");
for (const { name, typical, slowest, target } of results) {
  console.log(`| ${name} | ${typical} | ${slowest} | ${target} |`);
}
if (results.some(({ slowest, target }) => slowest > target)) process.exitCode = 1;
