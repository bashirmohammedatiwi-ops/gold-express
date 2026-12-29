/**
 * يطرق كل مسار في السيرفر كما يطرقه غريب، ومن لا يملك صلاحيته، ومن يعمل في مكان آخر، ومن
 * توقف، ومن يريد إسقاطه. يبني شركة تجريبية على قاعدة وحدها، فلا يمس غيرها. يفشل إذا وجد باباً مفتوحاً.
 */
import { app, messaging, owner } from "./company.ts";
import { counting } from "./counting.ts";
import { everyRole, hostile, strangers, withoutPermission } from "./probes.ts";
import type { Result } from "./requests.ts";
import { existence, gone, lists, outsiders, writes } from "./scope.ts";

const PROBES: Record<string, () => Promise<Result>> = {
  "بلا دخول أو من باب آخر": strangers,
  "بلا صلاحية": withoutPermission,
  "كان هنا ثم توقف": gone,
  "قوائم من مكان آخر": lists,
  "رقم ليس له": outsiders,
  "يكتب في فرع غيره": writes,
  "هل هو موجود": existence,
  "المبلغ قبل عدّه": counting,
  "كل دور بما يملك": everyRole,
  "طلب مؤذٍ": hostile,
};
const only = process.argv[2];
let isClean = true;
for (const [name, probe] of Object.entries(PROBES)) {
  if (only && !name.includes(only)) continue;
  const started = performance.now();
  const { tried, findings, unclear } = await probe();
  const seconds = Math.round((performance.now() - started) / 1000);
  console.log(`\n${name}: جُرّب ${tried}، وُجد ${findings.length}، في ${seconds} ث`);
  for (const { probe: who, path, what } of findings) console.log(`  ✗ ${who} | ${path} | ${what}`);
  for (const one of unclear) console.log(`  ? ${one}`);
  if (findings.length > 0) isClean = false;
}
await Promise.all([app.close(), messaging.close()]);
await owner.end();
process.exit(isClean ? 0 : 1);
