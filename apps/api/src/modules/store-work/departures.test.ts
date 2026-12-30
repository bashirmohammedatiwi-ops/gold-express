import type { StoreWorkItem } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { startCarrier } from "../../../test/carrier.ts";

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
