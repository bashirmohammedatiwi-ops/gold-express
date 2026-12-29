/** كل تقرير للشركة كلها ولإقليم ولفرع، في شهر كامل. الهدف ثانية: يُفتح ولا يُنتظر */
import { CALLS_BY, ENTERED_BY, OUTCOMES_BY, SILENCES, STUCK_BY } from "@dahab/shared";
import { closeAll, measure, results, signIn } from "./harness.ts";

const REPORT = 1000;
const MONTH = process.env.BENCH_MONTH ?? "from=2026-11-01&to=2026-11-30";
const WHO = {
  الشركة: "role = 'hq_admin' and is_active",
  إقليم: "role = 'region_manager' and is_active",
  فرع: "role = 'branch_manager' and is_active",
};

const urls: Record<string, string> = {
  map: "map?",
  stages: `stages?${MONTH}`,
  ...Object.fromEntries(
    ["created", "stored", "out", "ended"].map((basis) => [
      `outcomes ${basis}`,
      `outcomes?${MONTH}&basis=${basis}`,
    ]),
  ),
  ...Object.fromEntries(
    Object.keys(ENTERED_BY).map((by) => [`entered by ${by}`, `entered?${MONTH}&by=${by}`]),
  ),
  ...Object.fromEntries(Object.keys(STUCK_BY).map((by) => [`stuck by ${by}`, `stuck?by=${by}`])),
  repeated: `repeated?${MONTH}`,
  couriers: `couriers?${MONTH}`,
  "couriers by day": `couriers?${MONTH}&by=day`,
  pickups: `pickups?${MONTH}`,
  staff: `staff?${MONTH}`,
  ...Object.fromEntries(
    Object.keys(CALLS_BY).map((by) => [`calls by ${by}`, `calls?${MONTH}&by=${by}`]),
  ),
  ...Object.fromEntries(
    Object.keys(SILENCES).map((silence) => [
      `merchants ${silence}`,
      `merchants?silence=${silence}`,
    ]),
  ),
  ...Object.fromEntries(
    Object.keys(OUTCOMES_BY).map((by) => [`outcomes by ${by}`, `outcomes?${MONTH}&by=${by}`]),
  ),
};

for (const [who, where] of Object.entries(WHO)) {
  const cookie = await signIn(where);
  for (const [name, url] of Object.entries(urls)) {
    if (!name.startsWith(process.env.BENCH_ONLY ?? "")) continue;
    await measure(`${who}: ${name}`, REPORT, cookie, [`/api/reports/${url}`]);
  }
}
console.table(results);
await closeAll();
