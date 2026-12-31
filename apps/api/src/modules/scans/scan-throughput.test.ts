import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

function textOf(query: unknown) {
  if (typeof query === "string") return query;
  if (query && typeof query === "object" && "text" in query && typeof query.text === "string")
    return query.text;
  return "";
}

/** نعدّ القراءات المكلفة نفسها. وقت التنفيذ يتأثر بالأعمال الأخرى على جهاز الفحص. */
async function scanReads(cookie: string, session: number, code: string) {
  const spy = vi.spyOn(Client.prototype, "query");
  try {
    const result = await w.scan(cookie, session, code);
    expect(result.scan.ok, result.scan.message).toBe(true);
    const sql = spy.mock.calls.map(([q]) => textOf(q));
    const locks = sql.filter((q) => /from "shipments" .*for no key update/is.test(q));
    expect(locks).toHaveLength(1);
    expect(sql.filter((q) => /from "(holidays|courier_leaves)"/i.test(q))).toEqual([]);
    return sql;
  } finally {
    spy.mockRestore();
  }
}

test("تُقفل الشحنة مرة واحدة في الاستلام والخروج بلا تحميل العطل والإجازات", async () => {
  const { store, najafStore } = w.cookies;
  const incoming = await w.create();
  const receive = await w.openSession(najafStore, "receive", {}, w.najaf);
  await scanReads(najafStore, receive, incoming);
  expect((await w.get(incoming)).status).toBe("at_warehouse");

  const courierId = w.people.courier.id;
  const outgoing = await w.stored();
  const session = await w.openSession(store, "go_out", { courierId });
  const reads = await scanReads(store, session, outgoing);
  expect(reads.filter((q) => /(?:from|join) "courier_days"/i.test(q))).toHaveLength(1);
  const explicit = await w.stored();
  const picked = await scanReads(store, session, `=${explicit}`);
  expect(picked.some((q) => /from "shipments" inner join "branches"/i.test(q))).toBe(false);
  expect((await w.day(w.people.courier)).offer.fresh).toBe(2);
});

test("يبقى ترتيب الخيارات من الملصق إلى الوصل ولو كان الوصل الأقدم وظهر الطرد مرتين", async () => {
  const [receipt, carrier, old, own] = [
    await w.create(),
    await w.create(),
    await w.create(),
    await w.create(),
  ];
  await w.owner.query("update shipments set reference=$1 where number=$2", [own, receipt]);
  await w.owner.query("update shipments set carrier_number=$1 where number=any($2)", [
    own,
    [carrier, old],
  ]);
  await w.owner.query("update shipments set old_number=$1 where number=$2", [own, old]);
  const { najafStore } = w.cookies;
  const session = await w.openSession(najafStore, "receive", {}, w.najaf);
  const requestId = randomUUID();
  const answer = await w.scan(najafStore, session, own, { requestId });
  expect(answer.scan.reason).toBe("choose_parcel");
  expect(answer.choices?.map((choice) => choice.number)).toEqual([own, old, carrier, receipt]);
  expect(await w.scan(najafStore, session, own, { requestId })).toEqual(answer);
  await w.owner.query("update shipments set status='cancelled' where number=any($1)", [
    [old, carrier],
  ]);
  const again = await w.scan(najafStore, session, own);
  expect(again.choices?.map((choice) => choice.number)).toEqual([own, receipt]);
  expect((await w.scan(najafStore, session, `=${own}`)).scan.ok).toBe(true);
  expect((await w.get(receipt)).status).toBe("new");
});

test("لا يختفي الخيار السادس عندما يظهر أصلان سُلّما جزئياً مع راجعيهما", async () => {
  const own = await w.create();
  const old = await w.create();
  await w.owner.query(
    `update shipments set status='partially_delivered',
    old_number=case when number=$2 then $1 end where number in ($1,$2)`,
    [own, old],
  );
  const parcels: string[] = [];
  for (const parent of [own, old]) {
    const part = await w.create();
    await w.owner.query(
      `update shipments set split_from_id=(select id from shipments where number=$1),
      direction='return',status='at_warehouse' where number=$2`,
      [parent, part],
    );
    parcels.push(part);
  }
  for (let i = 0; i < 4; i++) parcels.push(await w.create());
  await w.owner.query("update shipments set carrier_number=$1 where number=any($2)", [
    own,
    parcels,
  ]);
  const { najafStore } = w.cookies;
  const id = await w.openSession(najafStore, "receive", {}, w.najaf);
  const result = await w.scan(najafStore, id, own);
  expect(result.scan.reason).toBe("many_matches");
  expect(result.choices).toBeUndefined();
  await w.owner.query("update shipments set carrier_number=null where number=$1", [parcels.pop()]);
  const five = await w.scan(najafStore, id, own);
  expect(five.choices?.map((choice) => choice.number)).toEqual(parcels);
  const audit = await w.openSession(najafStore, "stocktake", {}, w.najaf);
  expect((await w.scan(najafStore, audit, `=${own}`)).scan).toMatchObject({
    ok: true,
    code: parcels[0],
  });
});
