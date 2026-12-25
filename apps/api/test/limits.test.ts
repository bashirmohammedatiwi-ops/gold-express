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
  const operations = Object.values(paths).flatMap((path) => Object.values(path));
  expect(operations.length).toBeGreaterThan(40);
  const shapes = new Set(operations.map(({ responses }) => JSON.stringify(responses["4XX"])));
  expect(shapes.size).toBe(1);
  expect([...shapes][0]).toContain("message");
});
