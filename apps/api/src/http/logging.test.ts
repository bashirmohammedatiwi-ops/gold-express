import { Writable } from "node:stream";
import { sql } from "drizzle-orm";
import Fastify from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createWorld, type World } from "../../test/world.ts";
import { handleError } from "./error-handler.ts";
import { hideValues, LOGGING } from "./logging.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

const PHONE = "07709998877";
const NAME = "زينب";

test("عطل في القاعدة يُكتب بلا القيم التي كانت معه، ويبقى ما يُفهم به", async () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(String(chunk));
      done();
    },
  });
  const app = Fastify({ logger: { ...LOGGING, stream } });
  app.setErrorHandler(handleError);
  app.get("/broken", () =>
    w.db.asSystem((tx) => tx.execute(sql`select ${PHONE}::text, ${NAME}::int`)),
  );
  const url = `/broken?q=${encodeURIComponent(NAME)}&phone=${PHONE}&branchId=7`;
  expect((await app.inject(url)).statusCode).toBe(500);
  app.log.error(new Error(`no answer from ${PHONE}`));
  await app.close();

  const text = lines.join("");
  expect(text).not.toContain(PHONE);
  expect(text).not.toContain(NAME);
  expect(text).not.toContain(encodeURIComponent(NAME));
  expect(text).toContain("/broken?q=…&phone=…&branchId=7");
  expect(text).toContain("Failed query");
  // رمز PostgreSQL لقيمة ليست رقماً
  expect(text).toContain("22P02");
});

test("السجل يُبقي الأرقام والاختيارات، ويخفي الرموز وما كتبه الناس", () => {
  expect(hideValues("/api/shipments?status=delivered&page=2&from=2026-12-01")).toBe(
    "/api/shipments?status=delivered&page=2&from=2026-12-01",
  );
  expect(hideValues(`/api/users?q=ali&number=${PHONE}`)).toBe("/api/users?q=…&number=…");
  expect(hideValues("/api/track/AbCd1234AbCd1234?lang=ar")).toBe("/api/track/…?lang=ar");
});
