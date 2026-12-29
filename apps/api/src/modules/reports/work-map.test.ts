import {
  type MapReport,
  mapList,
  type ShipmentTotals,
  WORK_STAGE_CODES,
  type WorkStage,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let region: string;

/** في المخزن، أو في الطريق، أو مع مندوب. كلها خرجت من النجف إلى البصرة */
const IN_STORE = "status = 'at_warehouse', holder_type = 'branch'";
const ON_ROAD = "status = 'in_transit', holder_type = 'driver'";
const LATE = "status_changed_at = now() - interval '3 days'";
const stages = (): Record<WorkStage, string> => {
  const { najaf, basra, people } = w;
  const at = (branch: { id: number }) => `current_branch_id = ${branch.id}`;
  const withCourier = `status = 'out_for_delivery', holder_type = 'courier',
    holder_user_id = '${people.courier.id}', holder_name = 'علي'`;
  return {
    fresh: "status = 'new'",
    pickedUp: "status = 'picked_up'",
    unplaced: `${IN_STORE}, area_id = null, fee = null, destination_share = null,
      fee_source = null, destination_branch_id = null`,
    sending: `${IN_STORE}, ${at(najaf)}, ${LATE}`,
    travelling: ON_ROAD,
    ready: `${IN_STORE}, ${at(basra)}`,
    out: `${withCourier}, ${at(basra)}`,
    carrier: `status = 'out_for_delivery', holder_type = 'carrier', ${at(basra)}`,
    failed: `${IN_STORE}, ${at(basra)}, attempt_failed_at = now(), ${LATE}`,
    returnSending: `${IN_STORE}, ${at(basra)}, direction = 'return'`,
    returnTravelling: `${ON_ROAD}, direction = 'return'`,
    returnReady: `${IN_STORE}, ${at(najaf)}, direction = 'return', attempt_failed_at = now()`,
    returnOut: `${withCourier}, ${at(najaf)}, direction = 'return'`,
  };
};

beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  const set = async (values: string) =>
    w.owner.query(`update shipments set ${values} where number = $1`, [await w.create()]);
  for (const values of Object.values(stages())) await set(values);
  // ما انتهى لا مرحلة له، ولو بقي فيه ما كان عليه
  await set("status = 'delivered', attempt_failed_at = now()");
});
afterAll(() => w.close());

const map = (cookie: string, place = "") =>
  w.must<MapReport>(cookie, "GET", `/api/reports/map?${place}`);
const listed = async (cookie: string, filters: ReturnType<typeof mapList>) =>
  (
    await w.must<ShipmentTotals>(
      cookie,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

test("كل شحنة لم تنته في مرحلة واحدة، وكل رقم هو عدد قائمته، في كل نطاق", async () => {
  const everyone = await map(w.cookies.admin);
  expect(everyone.stages.map(({ stage, count }) => [stage, count])).toEqual(
    WORK_STAGE_CODES.map((stage) => [stage, 1]),
  );
  expect(everyone.total).toEqual({ count: WORK_STAGE_CODES.length, late: 2 });
  for (const { cookie, ...place } of [
    { cookie: w.cookies.admin },
    { cookie: w.cookies.manager, branchId: w.basra.id },
    { cookie: region, regionId: w.south.id },
  ]) {
    const { stages, total } = await map(cookie);
    expect(await listed(cookie, mapList(place, {}))).toBe(total.count);
    expect(await listed(cookie, mapList(place, { isLate: true }))).toBe(total.late);
    for (const { stage, count, late } of stages) {
      expect(await listed(cookie, mapList(place, { stage }))).toBe(count);
      expect(await listed(cookie, mapList(place, { stage, isLate: true }))).toBe(late);
    }
  }
});

test("أين تتكدس: الأكثر متأخراً أولاً ومعه مرحلته، والفرع الواحد لا يُقارن", async () => {
  const { stages, branches } = await map(w.cookies.admin);
  const late = new Map(stages.flatMap(({ stage, worst }) => (worst ? [[stage, worst.id]] : [])));
  expect(Object.fromEntries(late)).toEqual({ sending: w.najaf.id, failed: w.basra.id });
  expect(new Set(branches.map(({ id }) => id))).toEqual(new Set([w.najaf.id, w.basra.id]));
  expect(branches.find(({ id }) => id === w.najaf.id)).toMatchObject({ late: 1, stage: "sending" });
  expect(branches.find(({ id }) => id === w.basra.id)).toMatchObject({ late: 1, stage: "failed" });

  const one = await map(w.cookies.manager);
  expect(one.branches).toEqual([]);
  expect(one.stages.every(({ worst }) => worst === null)).toBe(true);
  // فرع خارج نطاقه لا يعطيه شيئاً
  const other = await map(w.cookies.manager, `branchId=${w.najaf.id}`);
  expect(other.total).toEqual({ count: 0, late: 0 });
});

test("المندوب لا يفتحها، ولها ملف", async () => {
  const get = (cookie: string, url: string) => w.call(cookie, "GET", url);
  expect((await get(w.cookies.courier, "/api/reports/map")).statusCode).toBe(403);
  const file = await get(w.cookies.admin, "/api/exports/report-map?format=xlsx");
  expect(file.statusCode).toBe(200);
});
