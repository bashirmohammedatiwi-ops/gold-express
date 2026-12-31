/**
 * كثيرون على صف واحد: رحلة واحدة ومندوب واحد وصندوق فرع واحد، على سيرفرين، وكل عمل يُرسل مرتين في
 * اللحظة نفسها كهاتف ظن أن الأول لم يصل: pnpm --filter @dahab/api bench:hot
 * بعده: لا حركة ضاعت ولا تكررت، ولا خطأ من السيرفر، ولا معاملتان قفلت كل منهما الأخرى.
 */
import { randomUUID } from "node:crypto";
import { closeAll, db, onlyId, owner, record, results } from "./harness.ts";
import { gatherDay, type Load, PARCELS_EACH } from "./rush/day-people.ts";
import { notesOf } from "./rush/day-work.ts";
import { asStaff, type Parcel } from "./rush/people.ts";
import { ledgerFailures, type Proof } from "./rush/proof.ts";
import { type Answer, Servers } from "./rush/servers.ts";

/** مندوبون يعودون معاً إلى صندوق واحد، ومن يحمل حمولة عشرة منهم */
const RETURNING = 12;
const BUSY = 10;
const ON_TRIP = 200;
const EXPENSES = 40;
/** ما يُرسل معاً قبل أن يُنتظر جوابه */
const TOGETHER = 20;
/** مئة طلب في اللحظة نفسها على صفوف قليلة، والسيرفران أقلعا الآن: نقيس أنهم ينتظرون دورهم ولا يُرفضون */
const PATIENCE = 5000;

const times = new Map<string, number[]>();
const wrong = new Map<string, number>();
const fails = (what: string) => wrong.set(what, (wrong.get(what) ?? 0) + 1);

// كل تشغيل يُقفل أيام مندوبيه، فله مندوبون جدد في أكبر المخازن
await owner.query(
  `insert into users (full_name, phone, role, scope, branch_id, must_change_password)
   select 'مندوب ' || n, '0771' || lpad(floor(random() * 1e7)::text, 7, '0'), 'courier', 'branch', branch, false
   from generate_series(1, $1) n, (select current_branch_id as branch from shipments
     where status = 'at_warehouse' and direction = 'forward' group by 1 order by count(*) desc limit 1) busiest
   on conflict do nothing`,
  [RETURNING + BUSY + 1],
);
const people = await gatherDay({
  ...{ branches: 1, receives: 0 },
  deliveries: (RETURNING + BUSY) * PARCELS_EACH,
});
const [branch] = people.branches;
if (!branch) throw new Error("no branch");
await owner.query("delete from rate_counters");
const failedBefore = await ledgerFailures(db, "2000-01-07");
const servers = new Servers();
await servers.start();

/** يُرسل مرتين معاً. جواب واحد على الأقل يُقبل، والثاني مثله أو رفض مفهوم، ولا خطأ من السيرفر أبداً */
async function twice(what: string, path: string, cookie: string, payloads: [object, object]) {
  const send = async (payload: object): Promise<Answer> => {
    const started = performance.now();
    const headers = asStaff(cookie);
    const answer = await servers.ask({ method: "POST", path, headers, payload });
    times.set(what, [...(times.get(what) ?? []), performance.now() - started]);
    if (answer.status >= 500) fails(`${what}: ${answer.status} ${answer.body.slice(0, 200)}`);
    return answer;
  };
  const answers = await Promise.all(payloads.map(send));
  const accepted = answers.find(({ status }) => status < 400);
  if (!accepted) throw new Error(`${what}: ${answers.map(({ body }) => body).join(" | ")}`);
  return JSON.parse(accepted.body);
}
const same = (what: string, path: string, cookie: string, payload: object = {}) =>
  twice(what, path, cookie, [payload, payload]);

async function inGroups<T>(all: readonly T[], run: (one: T) => Promise<unknown>) {
  for (let at = 0; at < all.length; at += TOGETHER)
    await Promise.all(all.slice(at, at + TOGETHER).map(run));
}

const open = async (what: object) =>
  (await same("فتح عمل مسح", "/api/scan-sessions", branch.store, { branchId: branch.id, ...what }))
    .id as number;
/** عاملان يمسحان الطرد نفسه في اللحظة نفسها: رقما طلبين، وحركة واحدة */
const scan = (what: string, session: number, code: string) =>
  twice(what, `/api/scan-sessions/${session}/scans`, branch.store, [
    { requestId: randomUUID(), code },
    { requestId: randomUUID(), code },
  ]);

const deliver = (load: Load, { number, amount }: Parcel) => {
  const now = new Date().toISOString();
  const result = {
    ...{ requestId: randomUUID(), number, result: "deliver", at: now, knownAt: now },
    collected: amount,
  };
  return same("المندوب يسلّم", "/api/courier-app/results", load.courier, {
    ...{ sentAt: now, results: [result] },
  });
};
async function handIn({ courierId, courier, parcels }: Load) {
  const cash = parcels.reduce((sum, { amount }) => sum + amount, 0);
  const path = `/api/couriers/${courierId}`;
  await same("إقفال يومه", `${path}/day/close`, branch?.manager ?? "", { note: null, kept: 0 });
  const count = await same("عدّ نقده", `${path}/cash-counts`, branch?.cashier ?? "", {
    notes: notesOf(cash),
  });
  if (!count.closedAt) {
    await same("موافقته", `/api/cash-closings/${count.id}/answer`, courier, { answer: "agreed" });
  }
  return cash;
}

// الحمولات: لواحد منهم عشر، والباقون يعودون معاً إلى الصندوق
const [first, ...others] = people.loads;
if (!first) throw new Error("no loads");
const busy: Load = {
  ...first,
  parcels: [first, ...others.slice(0, BUSY - 1)].flatMap(({ parcels }) => parcels),
};
const returning = others.slice(BUSY - 1);
await owner.query(
  `insert into courier_setups (courier_id, cash_limit) values ($1, 1000000000)
   on conflict (courier_id) do update set cash_limit = excluded.cash_limit`,
  [busy.courierId],
);
const toBranchId = branch.id === 1 ? 2 : 1;
// ما في مخزنه لفرع آخر. وما كان لعنوان عنده يصير لغيره إن قلّ
const { rows: far } = await owner.query<Parcel>(
  `update shipments set destination_branch_id = $4, status = 'at_warehouse', holder_type = 'branch',
     current_branch_id = $1
   where id in (select id from shipments
     where ((current_branch_id = $1 and status = 'at_warehouse')
         or (origin_branch_id = $1 and status = 'new' and number ~ '^[0-9]'))
       and direction = 'forward' and parcel_no is null and trip_id is null and bag_id is null
       and number <> all($2) order by id limit $3)
   returning number, cod_amount::int as amount`,
  [
    branch.id,
    people.loads.flatMap(({ parcels }) => parcels.map((p) => p.number)),
    ON_TRIP,
    toBranchId,
  ],
);
if (far.length < ON_TRIP) throw new Error(`${far.length} parcels for the trip. bench:fill again`);
const driverId = await onlyId(
  `select id from users where role = 'courier' and is_active and branch_id = $1
     and id <> all($2::uuid[]) order by id limit 1`,
  [branch.id, people.loads.map(({ courierId }) => courierId)],
);
const trip = await servers.ask({
  ...{ method: "POST", path: "/api/trips", headers: asStaff(branch.store) },
  payload: {
    ...{ fromBranchId: branch.id, toBranchId, driverId, vehicle: null },
    ...{ expectedAt: new Date(Date.now() + 36_000_000).toISOString(), isRelay: true },
  },
});
if (trip.status >= 400) throw new Error(trip.body);
const tripId: number = JSON.parse(trip.body).id;

const boxOf = async () =>
  Number(
    await onlyId(
      `select coalesce(sum(balance), 0)::text as id from accounts
       where kind = 'cash_box' and branch_id = $1`,
      [branch.id],
    ),
  );
const deadlocks = async () =>
  Number(
    await onlyId(
      "select deadlocks::text as id from pg_stat_database where datname = current_database()",
    ),
  );
const [boxBefore, locksBefore, startedAt] = [await boxOf(), await deadlocks(), new Date()];

// 1. الرحلة والتحميل معاً
const loading = await open({ kind: "load", tripId });
await Promise.all([
  inGroups(far, ({ number }) => scan("مسح إلى رحلة واحدة", loading, number)),
  (async () => {
    const session = await open({ kind: "go_out", courierId: busy.courierId });
    await inGroups(busy.parcels, ({ number }) => scan("مسح مع مندوب واحد", session, number));
  })(),
  ...returning.map(async ({ courierId, parcels }) => {
    const session = await open({ kind: "go_out", courierId });
    for (const { number } of parcels) await scan("مسح مع بقية المندوبين", session, number);
  }),
]);

// 2. مندوب واحد يسلّم مئة وخمسين معاً، والبقية يسلّمون ثم يقفون أمام صندوق واحد تخرج منه المصروفات أيضاً
const spent: number[] = [];
const counted = await Promise.all([
  inGroups(busy.parcels, (parcel) => deliver(busy, parcel)).then(() => handIn(busy)),
  ...returning.map(async (load) => {
    for (const parcel of load.parcels) await deliver(load, parcel);
    return handIn(load);
  }),
  ...Array.from({ length: EXPENSES }, async (_, n) => {
    const amount = 1000 + n * 250;
    const made = await servers.ask({
      ...{ method: "POST", path: "/api/expenses", headers: asStaff(branch.cashier) },
      payload: {
        branchId: branch.id,
        category: "fuel",
        amount,
        description: "وقود",
        receipt: null,
      },
    });
    if (made.status >= 400) throw new Error(made.body);
    const { id } = JSON.parse(made.body);
    await same("موافقة على مصروف", `/api/expenses/${id}/approve`, branch.manager);
    await same("دفع مصروف من الصندوق", `/api/expenses/${id}/pay`, branch.cashier);
    spent.push(amount);
    return 0;
  }),
]);
await servers.stop();

const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
const once = async (type: string, numbers: string[]) =>
  Number(
    await onlyId(
      `select count(*)::text as id from (
         select e.shipment_id from shipment_events e join shipments s on s.id = e.shipment_id
         where s.number = any($1) and e.at >= $2 and e.type = $3
         group by 1 having count(*) = 1) one`,
      [numbers, startedAt, type],
    ),
  );
/** التحميل سطر في الرحلة لا حدث في الشحنة */
const loaded = async (numbers: string[]) =>
  Number(
    await onlyId(
      `select count(*)::text as id from (
         select t.shipment_id from trip_shipments t join shipments s on s.id = t.shipment_id
         where s.number = any($1) and t.trip_id = $2 and s.trip_id = $2
         group by 1 having count(*) = 1) one`,
      [numbers, tripId],
    ),
  );
const out = [busy, ...returning].flatMap(({ parcels }) => parcels.map(({ number }) => number));
const trips = far.map(({ number }) => number);
const proofs: Proof[] = [
  { what: "حُمّلت في الرحلة مرة واحدة", expected: ON_TRIP, found: await loaded(trips) },
  { what: "خرجت مع مندوبها مرة واحدة", expected: out.length, found: await once("go_out", out) },
  { what: "سُلّمت مرة واحدة", expected: out.length, found: await once("deliver", out) },
  {
    ...{ what: "ما دخل الصندوق وخرج منه، بالدينار", expected: sum(counted) - sum(spent) },
    found: (await boxOf()) - boxBefore,
  },
];
const failed = (await ledgerFailures(db, "2000-01-08")) - failedBefore;
const locked = (await deadlocks()) - locksBefore;
for (const [name, took] of times) record(`${name}، ${took.length} مرة`, PATIENCE, took);
await closeAll();

console.log("| العمل | المعتاد (م.ث) | الأبطأ 5% (م.ث) | الهدف (م.ث) |\n|---|---|---|---|");
for (const { name, typical, slowest, target } of results)
  console.log(`| ${name} | ${typical} | ${slowest} | ${target} |`);
console.log("\n| بعد الضغط | ما يجب | في القاعدة |\n|---|---|---|");
for (const { what, expected, found } of proofs) console.log(`| ${what} | ${expected} | ${found} |`);
console.log(
  `\nخلل جديد في الفحص المالي: ${failed}\nأقفال متقاطعة: ${locked}\nأخطاء: ${wrong.size}`,
);
for (const [error, count] of wrong) console.log(`${count} × ${error}`);
const isWrong = failed + locked + wrong.size > 0 || proofs.some((p) => p.expected !== p.found);
if (isWrong || results.some(({ slowest, target }) => slowest > target)) process.exitCode = 1;
