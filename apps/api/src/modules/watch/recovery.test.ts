import { SYSTEM_PERMISSION, type SystemRecovery, systemRecoverySchema } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createWorld, type World } from "../../../test/world.ts";
import { Signs } from "../../lib/signs.ts";
import { LIMITS } from "./alarms.ts";
import { recoveryCheck } from "./recovery.ts";

let w: World;
let admin: string;
let signs: Signs;
const url = "/api/system/recovery";
const read = () => w.must<SystemRecovery>(admin, "GET", url);

beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  signs = new Signs(w.db);
});
beforeEach(async () => {
  await w.owner.query("truncate system_signs");
});
afterAll(() => w.close());

test("لا يكفي نطاق الشركة وحده ولا صلاحية الإدارة في فرع", async () => {
  expect((await w.call(null, "GET", url)).statusCode).toBe(401);
  const auditor = await w.signIn(await w.addPerson("auditor", "company"));
  expect((await w.call(auditor, "GET", url)).statusCode).toBe(403);
  await w.owner.query(
    "update roles set permissions = array_append(permissions, $1) where key = 'branch_manager'",
    [SYSTEM_PERMISSION],
  );
  try {
    const manager = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }),
    );
    expect((await w.call(manager, "GET", url)).statusCode).toBe(403);
  } finally {
    await w.owner.query(
      "update roles set permissions = array_remove(permissions, $1) where key = 'branch_manager'",
      [SYSTEM_PERMISSION],
    );
  }
});

test("تعرض الإدارة المؤشرات فقط دون مسارات أو أسماء ملفات أو علامات أخرى", async () => {
  await signs.failed("messages");
  const response = await w.call(admin, "GET", url);
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toContain("no-store");
  const body = response.json();
  expect(body).toEqual(systemRecoverySchema.parse(body));
  const blank = { status: "never", okAt: null, failingSince: null };
  expect(body.backup).toEqual({ ...blank, maxAgeMinutes: 27 * 60 });
  expect(body.restoreTest).toEqual({ ...blank, maxAgeMinutes: 35 * 24 * 60 });
  expect(body.archive).toEqual({ ...blank, status: "not_enabled", maxAgeMinutes: 15 });
});

test("فشل المحاولة بعد النجاح يظهر فوراً وينتهي بنجاح جديد، والوقت المستقبلي لا يطمئن الإدارة", async () => {
  await signs.ok("backup");
  await signs.ok("restore_test");
  const fine = await read();
  expect(fine.backup.status).toBe("current");
  expect(fine.restoreTest.status).toBe("current");
  await signs.failed("backup");
  const failed = await read();
  expect(failed.backup).toMatchObject({
    status: "failed",
    okAt: fine.backup.okAt,
    failingSince: expect.any(String),
  });
  await signs.ok("backup");
  expect((await read()).backup).toMatchObject({ status: "current", failingSince: null });
  await w.owner.query(
    "update system_signs set ok_at = now() + interval '1 hour' where key='backup'",
  );
  await w.owner.query(
    "update system_signs set ok_at = now() - interval '36 days' where key='restore_test'",
  );
  const stale = await read();
  expect(stale.backup.status).toBe("clock_skew");
  expect(stale.restoreTest.status).toBe("overdue");
});

test("التدريب لا ينتظر النسخ، وحدود الزمن تشمل آخر ملّي ثانية، ونجاح الأرشفة يتجاوز الفشل السابق", async () => {
  await signs.ok("backup");
  w.config.TRAINING = true;
  try {
    const training = await read();
    expect(training.backup).toMatchObject({ status: "training", okAt: null });
    expect(training.restoreTest.status).toBe("training");
    expect(training.archive.status).toBe("not_enabled");
  } finally {
    w.config.TRAINING = false;
  }
  const now = new Date();
  for (const limit of [LIMITS.backup, LIMITS.restore, LIMITS.archive]) {
    const okAt = new Date(now.getTime() - limit);
    const earlier = new Date(okAt.getTime() - 1);
    expect(recoveryCheck(now, limit, { okAt, failingSince: earlier }).status).toBe("current");
    expect(recoveryCheck(now, limit, { okAt: earlier, failingSince: null }).status).toBe("overdue");
    expect(recoveryCheck(now, limit, { okAt: null, failingSince: earlier }).status).toBe("failed");
  }
});
