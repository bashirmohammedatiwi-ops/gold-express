/**
 * دقيقة من ساعة الذروة على سيرفرين، ويسقط أحدهما وسطها: pnpm --filter @dahab/api bench:rush
 * بعده عدد الثواني وكم ضعفاً من الذروة: bench:rush 60 2
 * RUSH_DATABASE_URL عنوان PgBouncer أمام قاعدة القياس. بدونه يتصل السيرفران بالقاعدة مباشرة.
 */
import { setTimeout as pause } from "node:timers/promises";
import { closeAll, db, owner, PAGE, record, results } from "./harness.ts";
import { repeat } from "./rush/pace.ts";
import { gather } from "./rush/people.ts";
import { ledgerFailures, prove } from "./rush/proof.ts";
import { Servers } from "./rush/servers.ts";
import { plan, type Saved } from "./rush/work.ts";

const SECONDS = Number(process.argv[2] ?? 60);
const LOAD = Number(process.argv[3] ?? 1);
const BRANCHES = 100;
/** لكل فرع، وفيه زيادة عما تحتاجه الدقيقة */
const SCANS = Math.ceil(SECONDS * LOAD * 0.275);
const VISITS = Math.ceil(SECONDS * LOAD * 0.075);
/** يبدأ السيرفر بارداً كبعد كل نشر، فلا نقيس ثوانيه الأولى */
const WARM_UP = 15;
/** الجهاز ينطفئ بعد ثلث المدة، ويعود بعد عشر ثوانٍ */
const CRASH_AT = SECONDS / 3;
const RETURN_AFTER = 10_000;
/** حتى يعود الثاني ويسخن */
const CALM_AT = CRASH_AT + RETURN_AFTER / 1000 + WARM_UP;

const errors = new Map<string, number>();
/** ما انتظره الناس وسيرفر واحد يعمل، من كل الأعمال */
const whileDown: number[] = [];

const counts = (waited: number, second: number) => {
  const isCalm = second < CRASH_AT || second >= CALM_AT;
  if (!isCalm) whileDown.push(waited);
  return isCalm && second >= WARM_UP;
};

const people = await gather(BRANCHES, SCANS, VISITS);
const failedBefore = await ledgerFailures(db, "2000-01-03");
const startedAt = new Date();
const servers = new Servers();
await servers.start();
const saved: Saved = { orders: [], scans: [], delivered: [] };
const jobs = await plan(servers, people, saved, LOAD);
const pace = { startAt: performance.now() + 500, seconds: SECONDS, errors, counts };
const crash = pause(500 + CRASH_AT * 1000).then(() => servers.crash(RETURN_AFTER));
await Promise.all(
  jobs.map(async (job) =>
    record(`${job.name}، ${job.perSecond} في الثانية`, job.target, await repeat(job, pace)),
  ),
);
await crash;
record("كل الأعمال وأحد السيرفرين ساقط", PAGE, whileDown);
await servers.stop();

const proofs = await prove(owner, saved, startedAt);
const failed = (await ledgerFailures(db, "2000-01-04")) - failedBefore;
await closeAll();

console.log("| العمل | المعتاد (م.ث) | الأبطأ 5% (م.ث) | الهدف (م.ث) |\n|---|---|---|---|");
for (const { name, typical, slowest, target } of results)
  console.log(`| ${name} | ${typical} | ${slowest} | ${target} |`);
console.log("\n| بعد الضغط | قاله السيرفر | في القاعدة |\n|---|---|---|");
for (const { what, expected, found } of proofs) console.log(`| ${what} | ${expected} | ${found} |`);
console.log(`\nخلل جديد في الفحص المالي: ${failed}\nأخطاء: ${errors.size}`);
for (const [error, times] of errors) console.log(`${times} × ${error}`);
const isWrong = failed !== 0 || errors.size > 0 || proofs.some((p) => p.expected !== p.found);
if (isWrong || results.some(({ slowest, target }) => slowest > target)) process.exitCode = 1;
