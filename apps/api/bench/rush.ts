/**
 * دقيقة من ساعة الذروة على سيرفرين، ويسقط أحدهما وسطها: pnpm --filter @dahab/api bench:rush
 * بعده عدد الثواني وكم ضعفاً من الذروة: bench:rush 60 2
 * RUSH_DATABASE_URL عنوان PgBouncer أمام قاعدة القياس. بدونه يتصل السيرفران بالقاعدة مباشرة.
 */
import { setTimeout as pause } from "node:timers/promises";
import { closeAll, PAGE, record, results } from "./harness.ts";
import { gather } from "./rush/people.ts";
import { ledgerFailures, prove } from "./rush/proof.ts";
import { Servers } from "./rush/servers.ts";
import { type Job, plan, type Saved } from "./rush/work.ts";

const SECONDS = Number(process.argv[2] ?? 60);
const LOAD = Number(process.argv[3] ?? 1);
const BRANCHES = 100;
/** لكل فرع، وفيه زيادة عما تحتاجه الدقيقة */
const SCANS = Math.ceil(SECONDS * LOAD * 0.275);
const VISITS = Math.ceil(SECONDS * LOAD * 0.075);
/** يبدأ السيرفر بارداً كبعد كل نشر، فلا نقيس ثوانيه الأولى */
const WARM_UP = 5;
/** الجهاز ينطفئ بعد ثلث المدة، ويعود بعد عشر ثوانٍ */
const CRASH_AT = SECONDS / 3;
const RETURN_AFTER = 10_000;
/** حتى يعود الثاني ويسخن */
const CALM_AT = CRASH_AT + RETURN_AFTER / 1000 + WARM_UP;

const errors = new Map<string, number>();
/** ما انتظره الناس وسيرفر واحد يعمل، من كل الأعمال */
const whileDown: number[] = [];

/** الطلب يبدأ في موعده ولو تأخر الذي قبله، ووقته من موعده، كما يحسبه من ينتظر */
async function repeat({ name, perSecond, target, run }: Job, startAt: number): Promise<void> {
  const times: number[] = [];
  const running: Promise<void>[] = [];
  for (let turn = 0; turn < SECONDS * perSecond; turn++) {
    const second = turn / perSecond;
    const due = startAt + (turn * 1000) / perSecond;
    await pause(Math.max(0, due - performance.now()));
    running.push(
      run()
        .catch((error: Error) => error.message)
        .then((error) => {
          const waited = performance.now() - due;
          if (second >= CRASH_AT && second < CALM_AT) whileDown.push(waited);
          else if (second >= WARM_UP) times.push(waited);
          if (error) errors.set(`${name}: ${error}`, (errors.get(`${name}: ${error}`) ?? 0) + 1);
        }),
    );
  }
  await Promise.all(running);
  record(`${name}، ${perSecond} في الثانية`, target, times);
}

const people = await gather(BRANCHES, SCANS, VISITS);
const failedBefore = await ledgerFailures("2000-01-03");
const startedAt = new Date();
const servers = new Servers();
await servers.start();
const saved: Saved = { orders: [], scans: [], delivered: [] };
const jobs = await plan(servers, people, saved, LOAD);
const startAt = performance.now() + 500;
const crash = pause(500 + CRASH_AT * 1000).then(() => servers.crash(RETURN_AFTER));
await Promise.all(jobs.map((job) => repeat(job, startAt)));
await crash;
record("كل الأعمال وأحد السيرفرين ساقط", PAGE, whileDown);
await servers.stop();

const proofs = await prove(saved, startedAt);
const failed = (await ledgerFailures("2000-01-04")) - failedBefore;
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
