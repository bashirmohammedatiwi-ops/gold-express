import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isoDayOf, MOST_BULK } from "@dahab/shared";
import { app, db, owner, someAddress } from "../harness.ts";
import { type DayBranch, enter, enterMerchants, type Load, PARCELS_EACH } from "./day-people.ts";
import { type DaySaved, DayWork, shipmentForm } from "./day-work.ts";
import { asStaff } from "./people.ts";
import type { PilotSend } from "./pilot-http.ts";
import type { pilotMode } from "./pilot-mode.ts";
import { ledgerFailures, prove, proveCustody } from "./proof.ts";
import type { Ask } from "./servers.ts";

interface PilotLoad extends Load {
  ask: (request: Ask) => ReturnType<typeof timedAsk>;
  managerId: string;
  offset: number;
  numbers: string[];
}
const BRANCHES = 50;
const DEFAULT_PARALLEL = 8;
const received = new Map<
  string,
  { number: string; branch: number; merchant: number; amount: number }
>();
const saved: DaySaved = { orders: [], scans: [], delivered: [], counted: 0 };
const times = new Map<string, number[]>();

/** نقيس زمن الجواب كاملاً في الحالين، بما فيه قراءة آخر بايت عبر الشبكة المحلية. */
async function timedAsk(request: Ask, send?: PilotSend) {
  const { method, path, headers, payload } = request;
  const label = path.replaceAll(/\/(?:\d+|[0-9a-f-]{36})(?=\/|$)/g, "/:id");
  const samples = times.get(label) ?? [];
  times.set(label, samples);
  const start = performance.now();
  const response = send
    ? await send(request, someAddress())
    : await app.inject({
        method,
        url: path,
        headers,
        remoteAddress: someAddress(),
        ...(payload ? { payload } : {}),
      });
  samples.push(performance.now() - start);
  const { statusCode: status, body } = response;
  assert.ok(status >= 200 && status < 300, `${label}: ${status} ${body.slice(0, 180)}`);
  return { status, body, cuts: 0 };
}

async function setup(couriers: number, perCourier: number, send?: PilotSend): Promise<PilotLoad[]> {
  await owner.query("select set_config('bench.branches',$1,false)", [String(BRANCHES)]);
  for (const file of ["company", "owners"])
    await owner.query(await readFile(new URL(`../${file}.sql`, import.meta.url), "utf8"));
  const { rows } = await owner.query<{
    id: number;
    areaId: number;
    storeId: number | null;
    governorate: string;
    merchantId: number;
    memberId: number;
    personId: string;
    branch_manager: string;
    operations: string;
    accountant: string;
    couriers: string[];
  }>(
    `select b.id, b.governorate,
       (select min(id) from areas where branch_id=b.id) as "areaId",
       (select min(id) from stores where merchant_id=m.id) as "storeId",
       m.id as "merchantId", mm.id as "memberId", mm.person_id as "personId",
       array(select id from users where branch_id=b.id and role='courier' order by id limit $1) as couriers,
       ${["branch_manager", "operations", "accountant"]
         .map(
           (role) =>
             `(select id from users where branch_id=b.id and role='${role}' order by id limit 1) as ${role}`,
         )
         .join(",")}
     from branches b join lateral (select id from merchants where branch_id=b.id order by id limit 1) m on true
     join merchant_members mm on mm.merchant_id=m.id and mm.job='owner' order by b.id`,
    [couriers],
  );
  assert.equal(new Set(rows.map((r) => r.id)).size, BRANCHES);
  assert.equal(rows.length, BRANCHES);
  const merchants = await enterMerchants(rows);
  const staff = await enter(
    rows.flatMap((r) => [r.branch_manager, r.operations, r.accountant, ...r.couriers]),
  );
  // يمرّ الدور على الفروع الخمسين قبل عودة المخزن نفسه لمندوب آخر.
  const loads: PilotLoad[] = [];
  for (let round = 0; round < couriers; round++) {
    for (const r of rows) {
      const courierId = r.couriers[round];
      assert.ok(courierId);
      const branch: DayBranch = {
        id: r.id,
        merchantId: r.merchantId,
        merchant: merchants.get(r.memberId) ?? "",
        secret: "",
        manager: staff.get(r.branch_manager) ?? "",
        store: staff.get(r.operations) ?? "",
        cashier: staff.get(r.accountant) ?? "",
        area: { id: r.areaId, governorate: r.governorate },
        storeId: r.storeId,
        toReceive: [],
      };
      loads.push({
        ask: (request) => timedAsk(request, send),
        branch,
        offset: round * perCourier,
        managerId: r.branch_manager,
        numbers: [],
        courierId,
        courier: staff.get(courierId) ?? "",
        cash: 0,
        left: perCourier,
        parcels: [],
      });
    }
  }
  assert.equal(new Set(loads.map((l) => l.courierId)).size, BRANCHES * couriers);
  return loads;
}

/** يكتب التاجر من هاتفه. تختلف قيمة كل طرد للتحقق من كل قيد بنفسه */
async function create(load: PilotLoad, i: number) {
  const { branch } = load;
  const amount = 20000 + (i % PARCELS_EACH) * 1000 + branch.id * 1000;
  const reference = `P-${branch.id}-${load.offset + i}`;
  const payload = { ...shipmentForm(branch), codAmount: amount, reference, goods: [] };
  const request: Ask = {
    method: "POST",
    path: "/api/merchant-app/shipments",
    headers: { cookie: `dahab_merchant=${branch.merchant}` },
    payload,
  };
  const { number } = JSON.parse((await load.ask(request)).body);
  // ضاع جواب أول شحنة فأعاد الهاتف طلبها بالمفتاح نفسه.
  if (i === 0) assert.equal(JSON.parse((await load.ask(request)).body).number, number);
  assert.ok(typeof number === "string" && number.length);
  received.set(reference, { number, branch: branch.id, merchant: branch.merchantId, amount });
  saved.orders.push(reference);
  if (i < MOST_BULK) load.numbers.push(number);
  if (i < load.left) {
    load.parcels.push({ number, amount });
    branch.toReceive.push(number);
  }
}

/** المدير يراجع أرقاماً قديمة مع شحنات لم تصل المخزن بعد، ثم يعيد الفحص بعد الخروج. */
async function checkSelection(load: PilotLoad, expected: string[]) {
  const { body } = await load.ask({
    method: "POST",
    path: "/api/shipments/selection?status=at_warehouse",
    headers: asStaff(load.branch.manager),
    payload: { numbers: load.numbers, expectedUserId: load.managerId },
  });
  assert.deepEqual(JSON.parse(body), { numbers: expected });
}

async function deliver(load: PilotLoad, retry: boolean) {
  // ضاعت أجوبة أول إدخال للمخزن وأول إخراج منه وأول تسليم في كل جولة.
  const repeated = new Set<string>();
  const withRetries = async (request: Ask) => {
    const answer = await load.ask(request);
    const { path } = request;
    if (
      retry &&
      !repeated.has(path) &&
      (path.endsWith("/scans") || path === "/api/courier-app/results")
    ) {
      assert.deepEqual(JSON.parse((await load.ask(request)).body), JSON.parse(answer.body));
      repeated.add(path);
    }
    return answer;
  };
  const later: (() => Promise<string | null>)[] = [];
  const work = new DayWork(
    { ask: withRetries },
    { company: "", region: "", branches: [load.branch], loads: [load], tracked: [] },
    saved,
    (_name, _target, run) => later.push(run),
  );
  await work.open();
  for (const _ of load.parcels) assert.equal(await work.receive(), null);
  await checkSelection(
    load,
    load.parcels.map((p) => p.number),
  );
  for (const _ of load.parcels) assert.equal(await work.goOut(), null);
  await checkSelection(load, []);
  for (const _ of load.parcels) assert.equal(await work.deliver(), null);
  for (const run of later) assert.equal(await run(), null);
  assert.equal(load.left, 0);
  assert.equal(later.length, 2);
  assert.equal(repeated.size, retry ? 3 : 0);
}

async function verify(loads: Load[], start: Date, count: number) {
  const delivered = loads.reduce((n, l) => n + l.parcels.length, 0);
  assert.equal(saved.orders.length, count);
  assert.equal(saved.scans.length, delivered);
  assert.equal(saved.delivered.length, delivered);
  // هذه قاعدة جديدة، لذا ينبغي أن يطابق كل صف جواب الهاتف وفرع التاجر الذي أنشأه.
  const stored = await owner.query<{
    ref: string;
    number: string;
    branch: number;
    merchant: number;
    amount: number;
  }>(
    "select reference as ref, number, origin_branch_id as branch, merchant_id as merchant, cod_amount::int as amount from shipments",
  );
  assert.equal(stored.rows.length, count);
  for (const { ref, ...actual } of stored.rows) {
    assert.deepEqual(actual, received.get(ref));
    received.delete(ref);
  }
  assert.equal(received.size, 0);
  const planned = loads.flatMap(({ courierId, branch, parcels }) =>
    parcels.map(({ number }) => ({ number, courierId, branchId: branch.id })),
  );
  const proofs = [...(await prove(owner, saved, start)), ...(await proveCustody(owner, planned))];
  for (const p of proofs) assert.equal(p.found, p.expected, p.what);
  const { rows } = await owner.query<{
    id: string;
    counted: number;
    shipments: number;
    owed: number;
  }>(
    "select courier_id as id,counted::int,shipments,owed::int from cash_closings where closed_at is not null",
  );
  assert.equal(rows.length, loads.length);
  const countByCourier = new Map(rows.map((r) => [r.id, r]));
  assert.equal(countByCourier.size, loads.length);
  for (const load of loads) {
    const row = countByCourier.get(load.courierId);
    assert.equal(row?.counted, load.cash);
    assert.equal(row?.owed, load.cash);
    assert.equal(row?.shipments, load.parcels.length);
  }
  assert.equal(
    saved.counted,
    saved.delivered.reduce((sum, p) => sum + p.amount, 0),
  );
  const failures = await ledgerFailures(db, isoDayOf(new Date()));
  assert.equal(failures, 0);
  console.log(JSON.stringify({ proofs, closed: rows.length, counted: saved.counted, failures }));
}

export async function runPilot(
  mode: ReturnType<typeof pilotMode>,
  afterSetup?: () => void,
  send?: PilotSend,
) {
  const parallel = send ? BRANCHES : DEFAULT_PARALLEL;
  const all = mode === "--all-delivered";
  const couriers = all ? 40 : 1;
  const each = mode ? 1000 : PARCELS_EACH;
  const perCourier = all ? each / couriers : PARCELS_EACH;
  assert.ok(Number.isInteger(perCourier) && perCourier <= MOST_BULK);
  const loads = await setup(couriers, perCourier, send);
  afterSetup?.();
  const start = new Date();
  const begin = performance.now();
  for (let at = 0; at < loads.length; at += parallel) {
    const batch = loads.slice(at, at + parallel);
    const results = await Promise.allSettled(
      batch.map(async (load) => {
        for (let i = 0; i < each / couriers; i++) await create(load, i);
        await deliver(load, mode !== "--full");
      }),
    );
    for (const r of results) if (r.status === "rejected") throw r.reason;
    if (!all || saved.orders.length % 2000 === 0)
      console.log(`${saved.orders.length} orders, ${saved.delivered.length} delivered`);
  }
  const seconds = (performance.now() - begin) / 1000;
  console.log(
    JSON.stringify({
      branches: BRANCHES,
      each,
      couriers: loads.length,
      retries: loads.length * (mode === "--full" ? 1 : 4),
      parallel,
      transport: send ? "http" : "inject",
      seconds,
    }),
  );
  for (const [path, took] of times) {
    took.sort((a, b) => a - b);
    const n = took.length;
    const rank = (p: number) => took[Math.ceil(p * n) - 1];
    console.log(JSON.stringify({ path, n, p50: rank(0.5), p95: rank(0.95), p99: rank(0.99) }));
  }
  await verify(loads, start, BRANCHES * each);
}
