/**
 * يوم عمل كامل على سيرفرين: الإدخال والمسح والتوصيل وإقفال المندوبين وعدّ نقدهم، ومعها البوابة
 * والربط والشاشات والتقارير، كلها معاً: pnpm --filter @dahab/api bench:day
 * بعده عدد الثواني وكم ضعفاً من 150,000 شحنة في اليوم: bench:day 900 1
 */
import { cpus } from "node:os";
import { closeAll, db, owner, record, results } from "./harness.ts";
import { gatherDay } from "./rush/day-people.ts";
import { type DaySaved, DayWork } from "./rush/day-work.ts";
import { addError, repeat } from "./rush/pace.ts";
import { ledgerFailures, prove } from "./rush/proof.ts";
import { Servers } from "./rush/servers.ts";
import { printGrowth, sizes, Watch } from "./rush/watch.ts";

const SECONDS = Number(process.argv[2] ?? 600);
const LOAD = Number(process.argv[3] ?? 1);
const BRANCHES = 500;
const SHIPMENTS_A_DAY = 150_000;
/**
 * يبدأ السيرفران باردين كبعد كل نشر، فيزيد العمل معهما ولا نقيس هذه الثواني. كامل العمل على
 * سيرفرين أقلعا الآن يملأ معالجيهما دقيقتين.
 */
const WARM_UP = 60;

const people = await gatherDay({
  ...{ branches: BRANCHES, receives: Math.ceil((SECONDS + WARM_UP) * LOAD * 19) },
  // وزيادة لمن يُحمَّل في آخر القياس
  deliveries: Math.ceil((SECONDS + WARM_UP) * LOAD * 6) + 500,
});
const failedBefore = await ledgerFailures(db, "2000-01-05");
const servers = new Servers();
await servers.start();
const watch = new Watch(servers);
await watch.calm();
const before = await sizes();
const startedAt = new Date();

const saved: DaySaved = { orders: [], scans: [], delivered: [], counted: 0 };
const errors = new Map<string, number>();
/** ما يتبع غيره، ووقته من بدايته */
const following: Promise<void>[] = [];
const times = new Map<string, { target: number; took: number[] }>();
const work = new DayWork(servers, people, saved, (name, target, run) => {
  const from = performance.now();
  const one = times.get(name) ?? { target, took: [] };
  times.set(name, one);
  following.push(
    run()
      .catch((error: Error) => error.message)
      .then((error) => {
        one.took.push(performance.now() - from);
        if (error) addError(errors, name, error);
      }),
  );
});
const jobs = work.jobs(LOAD);
await work.open();

watch.start();
await watch.look();
const workBefore = await watch.work();
const pace = {
  ...{ startAt: performance.now() + 500, seconds: SECONDS, growsFor: WARM_UP, errors },
  counts: (waited: number, second: number) => {
    watch.asked(second, waited);
    return second >= WARM_UP;
  },
};
let asked = 0;
await Promise.all(
  jobs.map(async (job) => {
    const waits = await repeat(job, pace);
    asked += waits.length;
    record(`${job.name}، ${job.perSecond} في الثانية`, job.target, waits);
  }),
);
// ما يتبع قد يتبعه غيره: يُقفل اليوم ثم يُعدّ النقد
for (let done = 0; done < following.length; ) {
  done = following.length;
  await Promise.all(following);
}
await watch.look();
watch.stop();
const workAfter = await watch.work();
for (const [name, { target, took }] of times) record(`${name}، ${took.length} مرة`, target, took);
await servers.stop();

const after = await sizes();
const proofs = await prove(owner, saved, startedAt);
const { rows: counted } = await owner.query<{ n: string }>(
  "select coalesce(sum(counted), 0)::text as n from cash_closings where closed_at >= $1",
  [startedAt],
);
proofs.push({
  ...{ what: "ما عدّه المحاسبون، بالدينار", expected: saved.counted, found: Number(counted[0]?.n) },
});
const failed = (await ledgerFailures(db, "2000-01-06")) - failedBefore;
await closeAll();

console.log(`\n${SECONDS} ثانية، ${LOAD}x، ${cpus().length} معالجات، ${asked} طلباً`);
console.log("| العمل | المعتاد (م.ث) | الأبطأ 5% (م.ث) | الهدف (م.ث) |\n|---|---|---|---|");
for (const { name, typical, slowest, target } of results)
  console.log(`| ${name} | ${typical} | ${slowest} | ${target} |`);
watch.print();
// ما أخذه عمل هذه المدة كله، ولو تأخر وانتهى بعدها
const cores = (what: "servers" | "database") =>
  ((workAfter[what] - workBefore[what]) / (SECONDS + WARM_UP / 2)).toFixed(2);
console.log(
  `\nما يحتاجه هذا العمل من معالجات: ${cores("servers")} للسيرفرين، و${cores("database")} للقاعدة`,
);
printGrowth(before, after, SHIPMENTS_A_DAY / Math.max(1, saved.orders.length));
console.log("\n| بعد اليوم | قاله السيرفر | في القاعدة |\n|---|---|---|");
for (const { what, expected, found } of proofs) console.log(`| ${what} | ${expected} | ${found} |`);
console.log(`\nخلل جديد في الفحص المالي: ${failed}\nأخطاء: ${errors.size}`);
for (const [error, count] of errors) console.log(`${count} × ${error}`);
const isWrong = failed !== 0 || errors.size > 0 || proofs.some((p) => p.expected !== p.found);
if (isWrong || results.some(({ slowest, target }) => slowest > target)) process.exitCode = 1;
