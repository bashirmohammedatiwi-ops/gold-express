import {
  type Dispatch,
  isoDayOf,
  type Picked,
  type ScanSession,
  type StoreWorkItem,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { handTo, startCarrier } from "../../../test/carrier.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

test("تُجمع الرحلات حسب الوجهة بعد استبعاد محافظات الناقل، ويبقى الراجع في طريقه إلى فرع التاجر", async () => {
  const { admin, mosulManager, najafStore } = w.cookies;
  const carrier = await startCarrier(w, "manual");
  const nineveh = { governorate: "nineveh", areaId: w.areas.mosul };
  await w.stored({}, w.mosul);
  await w.stored({}, w.mosul);
  // شحنة لمحافظة أخرى كانت تُخدم من فرع البصرة قبل تغيير التغطية.
  const other = await w.stored(nineveh, w.mosul);
  await w.owner.query("update shipments set destination_branch_id = $1 where number = $2", [
    w.basra.id,
    other,
  ]);
  const back = await w.stored({}, w.mosul);
  await w.owner.query("update shipments set direction = 'return' where number = $1", [back]);
  // المحلي لا يحتاج رحلة، وما عند مخزن آخر لا يدخل في العدد حتى عند الإدارة.
  await w.stored(nineveh, w.mosul);
  await w.stored({}, w.najaf);
  const url = `/api/store-work?branchId=${w.mosul.id}`;
  const departures = async (cookie: string) => {
    const rows = await w.must<StoreWorkItem[]>(cookie, "GET", url);
    return rows
      .filter((item) => item.kind === "load")
      .map(({ toBranchId, waiting, done, subjectId }) => ({
        toBranchId,
        waiting,
        done,
        subjectId,
      }));
  };
  const basra = { toBranchId: w.basra.id, waiting: 3, done: 0, subjectId: null };
  const najaf = { ...basra, toBranchId: w.najaf.id, waiting: 1 };
  expect(await departures(mosulManager)).toEqual([basra, najaf]);
  expect(await departures(admin)).toEqual([basra, najaf]);
  expect((await w.call(najafStore, "GET", url)).statusCode).toBe(404);
  // الناقل يخدم البصرة وحدها، فلا يُستبعد كل ما يتجه إلى الفرع نفسه.
  await w.owner.query("update branches set stage = 'not_started' where id = $1", [w.basra.id]);
  const partial = await departures(mosulManager);
  expect(partial).toHaveLength(2);
  expect(partial).toEqual(expect.arrayContaining([{ ...basra, waiting: 1 }, najaf]));
  // بإضافة نينوى تسقط الوجهة الخالية تماماً. الراجع لا يخرج مع الناقل.
  await w.must(admin, "PUT", `/api/carriers/${carrier}/prices`, {
    prices: ["basra", "nineveh"].map((governorate) => ({
      governorate,
      centerFee: 4000,
      edgeFee: 6000,
      returnFee: 1000,
      isRouted: true,
    })),
  });
  expect(await departures(mosulManager)).toEqual([najaf]);
  await w.owner.query("update branches set stage = 'working' where id = $1", [w.basra.id]);
  expect(await departures(mosulManager)).toEqual([basra, najaf]);
});

test("ما في قائمة شركة توصيل لا يُعرض لرحلة ولا لمندوب، ويعود حين يُخرج منها", async () => {
  const { manager, store, admin } = w.cookies;
  const { basra, people } = w;
  const carrier = await startCarrier(w, "manual");
  const [local, far] = [await w.stored(), await w.stored()];
  const planned = await w.stored();
  const day = isoDayOf(new Date());
  const [id, courierId] = [basra.id, people.courier.id];
  await w.owner.query("update shipments set destination_branch_id = $1 where number = $2", [
    w.najaf.id,
    far,
  ]);
  await w.owner.query("update shipments set planned_courier_id = $1 where number = $2", [
    courierId,
    planned,
  ]);
  // الشركة هنا لا تأخذ كل ما في المحافظة: ما في قائمتها وحده يخرج من العمل
  await w.must(admin, "PUT", `/api/carriers/${carrier}/prices`, {
    prices: [
      { governorate: "basra", centerFee: 4000, edgeFee: 6000, returnFee: 1000, isRouted: false },
    ],
  });
  const now = async () => {
    const work = await w.must<StoreWorkItem[]>(store, "GET", `/api/store-work?branchId=${id}`);
    const waiting = (kind: string) =>
      work.filter((item) => item.kind === kind).reduce((sum, item) => sum + item.waiting, 0);
    const url = `/api/dispatch?branchId=${id}&day=${day}`;
    const { total: ready } = await w.must<Dispatch>(manager, "GET", url);
    const { id: session } = await w.must<{ id: number }>(store, "POST", "/api/scan-sessions", {
      ...{ kind: "go_out", branchId: id, courierId },
    });
    const going = await w.must<ScanSession>(store, "GET", `/api/scan-sessions/${session}`);
    return {
      load: waiting("load"),
      goOut: waiting("go_out"),
      ready,
      going: going.counters.missing,
    };
  };
  const before = await now();
  const batchId = await handTo(w, carrier, local, far, planned);
  const during = await now();
  expect(during).toEqual({
    load: before.load - 1,
    goOut: before.goOut - 1,
    ready: before.ready - 2,
    going: before.going - 1,
  });
  // ولا يُسند ما فيها إلى مندوب
  const picked = await w.must<Picked>(manager, "POST", "/api/dispatch/pick", {
    ...{ courierId, day, code: local, picked: 0 },
  });
  expect(picked).toMatchObject({ answer: "refused", message: expect.stringContaining("في قائمة") });
  for (const number of [local, far, planned]) {
    await w.must(store, "POST", `/api/carrier-batches/${batchId}/put-back`, { number });
  }
  expect(await now()).toEqual(before);
});

test("لا تجتمع الشحنة في كيس وفي قائمة شركة توصيل، أيهما كان أولاً", async () => {
  const { store } = w.cookies;
  const carrier = await startCarrier(w, "manual");
  const [listed, bagged] = [await w.stored(), await w.stored()];
  await w.owner.query("update shipments set destination_branch_id = $1 where number = any($2)", [
    w.najaf.id,
    [listed, bagged],
  ]);
  const list = (code: string) =>
    w.call(store, "POST", `/api/carriers/${carrier}/scan`, { branchId: w.basra.id, code });
  const { id: bagId } = await w.must<{ id: number }>(store, "POST", "/api/bags", {
    ...{ fromBranchId: w.basra.id, toBranchId: w.najaf.id },
  });
  const bag = await w.openSession(store, "bag", { bagId }, w.basra);
  const inList = await list(listed);
  expect(inList.statusCode).toBe(200);
  const refused = (await w.scan(store, bag, listed)).scan;
  expect(refused).toMatchObject({ ok: false, message: expect.stringContaining("في قائمة") });
  expect((await w.scan(store, bag, bagged)).scan.ok).toBe(true);
  const inBag = await list(bagged);
  expect(inBag.statusCode).toBe(409);
  expect(inBag.json().code).toBe("in_bag");

  // من خرجت من مكانها الأول تدخل الآخر
  await w.must(store, "POST", `/api/carrier-batches/${inList.json().batchId}/put-back`, {
    number: listed,
  });
  expect((await w.scan(store, bag, listed)).scan.ok).toBe(true);
  const unbag = await w.openSession(store, "unbag", { bagId }, w.basra);
  expect((await w.scan(store, unbag, bagged)).scan.ok).toBe(true);
  expect((await list(bagged)).statusCode).toBe(200);
});
