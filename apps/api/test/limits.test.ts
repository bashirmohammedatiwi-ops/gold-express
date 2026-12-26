/** ما يضمن أن الواجهة البرمجية تبقى سريعة ومفهومة لمن يربط معها */
import { afterAll, beforeAll, expect, test } from "vitest";
import { createWorld, type Person, type World } from "./world.ts";

let w: World;
let person: Person;
let cookie: string;

beforeAll(async () => {
  w = await createWorld();
  person = await w.addPerson("hq_admin", "company");
  cookie = await w.signIn(person);
});
afterAll(() => w.close());

test("حد الطلبات لكل مستخدم مشترك بين السيرفرات، ويرجع بعد دقيقة", async () => {
  const load = async () => (await w.call(cookie, "GET", "/api/branches")).statusCode;
  await w.owner.query("update rate_counters set hits = 1200, since = now() where user_id = $1", [
    person.id,
  ]);
  expect(await load()).toBe(429);
  const other = await w.signIn(await w.addPerson("hq_admin", "company"));
  expect((await w.call(other, "GET", "/api/branches")).statusCode).toBe(200);
  await w.owner.query(
    "update rate_counters set since = now() - interval '61 seconds' where user_id = $1",
    [person.id],
  );
  expect(await load()).toBe(200);
});

test("كل مسار موثق، وشكل الخطأ واحد فيها كلها", async () => {
  const { paths } = (await w.call(null, "GET", "/api/openapi.json")).json() as {
    paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
  };
  // واجهة الربط لها شكلها، لأنه يُقرأ في أنظمة التجار ولا يتغير مع شاشاتنا
  for (const isPublic of [false, true]) {
    const operations = Object.entries(paths)
      .filter(([path]) => path.startsWith("/v1/") === isPublic)
      .flatMap(([, path]) => Object.values(path));
    expect(operations.length).toBeGreaterThan(20);
    const shapes = new Set(operations.map(({ responses }) => JSON.stringify(responses["4XX"])));
    expect(shapes.size).toBe(1);
    expect([...shapes][0]).toContain("message");
  }
});

test("فحص السيرفر يحذر قبل أن تنتهي أقسام السجلات", async () => {
  const warnings = async () => (await w.call(null, "GET", "/api/health")).json().warnings;
  expect(await warnings()).toEqual([]);
  const { rows } = await w.owner.query<{ name: string }>(
    "select to_char(now() + interval '2 months', '\"shipment_events_\"YYYY_MM') as name",
  );
  const part = rows[0]?.name;
  await w.owner.query(`alter table ${part} rename to not_ready`);
  expect(await warnings()).toEqual(["log_partitions_ending"]);
  await w.owner.query(`alter table not_ready rename to ${part}`);
});

test("كل قسم من السجلات يُنظف بعد تغيّر واحد من المئة، ومنه ما يُنشأ كل شهر", async () => {
  const { rows } = await w.owner.query<{ late: string[]; parts: number }>(
    `select count(*)::int as parts, coalesce(array_agg(relname::text) filter (
       where reloptions is null or not 'autovacuum_vacuum_scale_factor=0.01' = any(reloptions)), '{}') as late
     from pg_inherits join pg_class on oid = inhrelid
     where inhparent = any (partitioned_logs()::regclass[])`,
  );
  expect(rows[0]?.late).toEqual([]);
  expect(rows[0]?.parts).toBeGreaterThan(90);
});
