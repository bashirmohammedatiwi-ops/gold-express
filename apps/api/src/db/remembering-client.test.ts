import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { APP_URL } from "../../test/env.ts";
import { createWorld, type World } from "../../test/world.ts";
import { Db } from "./client.ts";
import { learn, nameOf, withCodes } from "./remembering-client.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

test("الرموز تُكتب في النص ويُعاد ترقيم ما بقي", () => {
  expect(withCodes("a = $1 and b = $2 and c = $3 or a = $1", ["new", 7, true])).toEqual({
    text: "a = 'new' and b = $1 and c = 'true' or a = 'new'",
    values: [7],
  });
});

test("ما يكتبه الناس يبقى قيمة", () => {
  const typed = ["o'brien", "a b", "New", "x", "شحنة", "a;b", "a\\", "07701234567", "", null, 5];
  for (const value of typed)
    expect(withCodes("a = $1", [value])).toEqual({ text: "a = $1", values: [value] });
});

test("القاعدة تفهم الرمز كما كانت تفهم القيمة", async () => {
  const [row] = await w.db.asSystem(async (tx) => {
    const { rows } = await tx.execute(sql`select ${"new"} as code, ${true}::boolean as yes,
      ${"ready"} = any(array['ready']) as listed, ${12}::int as number, ${"o'brien"}::text as name,
      jsonb_build_object('state', ${"done"}::text) as json`);
    return rows;
  });
  expect(row).toEqual({
    ...{ code: "new", yes: true, listed: true, number: 12, name: "o'brien" },
    json: { state: "done" },
  });
});

// الخطة العامة لا ترى القيم، فلا تستعمل فهرساً شرطه حالة إلا إذا كانت الحالة في النص
test("خطة محفوظة لحالة واحدة تقرأ من فهرسها", async () => {
  const plan = await w.db.asSystem(async (tx) => {
    await tx.execute(sql`set local plan_cache_mode = force_generic_plan`);
    await tx.execute(sql`set local enable_seqscan = off`);
    const { rows } = await tx.execute<{ "QUERY PLAN": string }>(
      sql`explain (generic_plan) select id from shipments where status = ${"at_warehouse"}
        and current_branch_id = ${w.basra.id}`,
    );
    return rows.map((row) => row["QUERY PLAN"]).join("\n");
  });
  expect(plan).toMatch(/shipments_(stored|open)_idx/);
});

// خلف PgBouncer يبقى الاتصال بالقاعدة ساعة، فلولا هذا لرُفض كل طلب مثله حتى بعد تبديل السيرفر
test("ترحيل يغيّر ما ترجعه دالة: يُرفض طلب واحد على الأكثر، وما بعده يعمل", async () => {
  const make = (returns: string, body: string) =>
    w.owner.query(`drop function if exists renewed_by_migration(integer);
      create function renewed_by_migration(a integer) returns table(${returns})
        language sql as '${body}'`);
  const db = new Db(APP_URL, 1);
  const ask = () =>
    db.asSystem(async (tx) => {
      const { rows } = await tx.execute(sql`select * from renewed_by_migration(${7})`);
      return rows[0];
    });
  try {
    await make("x integer", "select a");
    for (let i = 0; i < 25; i += 1) await ask();
    await make("x integer, y integer", "select a, a");
    await ask().catch(() => undefined);
    expect(await ask()).toEqual({ x: 7, y: 7 });
    await make("x integer", "select a");
    await ask().catch(() => undefined);
    expect(await ask()).toEqual({ x: 7 });
  } finally {
    await db.close();
    await w.owner.query("drop function renewed_by_migration(integer)");
  }
});

const run = (text: string, times: number[]) => {
  for (const took of times) learn(text, took);
  return nameOf(text);
};
const twenty = (took: number) => Array.from({ length: 20 }, () => took);

test("الاستعلام السريع المتكرر تُحفظ خطته، والثقيل يُخطط كل مرة", () => {
  expect(run("quick", twenty(2).slice(1))).toBeUndefined();
  expect(run("quick", [900])).toMatch(/^q_[0-9a-f]{32}$/);
  expect(run("report", twenty(300))).toBeUndefined();
  expect(run("report", twenty(2))).toBeUndefined();
});

test("ما ثقُل بعد أن حُفظت خطته يعود إلى التخطيط، ومرات بطيئة قليلة لا تكفي", () => {
  expect(run("turns", twenty(5))).toBeDefined();
  expect(run("turns", [...twenty(800).slice(12), ...twenty(5).slice(8)])).toBeDefined();
  // اتصال جديد يخططها خمس مرات قبل أن يحفظها، فتختلط السريعة بالبطيئة
  expect(run("turns", [...twenty(5).slice(12), ...twenty(800).slice(8)])).toBeUndefined();
});

test("حين تمتلئ الأسماء يخرج الأقدم استعمالاً، لا ما يتكرر", () => {
  run("busy", twenty(2));
  run("forgotten", twenty(2));
  for (let k = 0; k < 250; k += 1) {
    run(`passing ${k}`, twenty(2));
    nameOf("busy");
  }
  expect(nameOf("busy")).toBeDefined();
  expect(nameOf("forgotten")).toBeUndefined();
});
