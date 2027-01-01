import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createWorld } from "../../../test/world.ts";
import { Background } from "../../lib/background.ts";
import { type SignKey, Signs } from "../../lib/signs.ts";
import { alarmsNow } from "./alarms.ts";

// قرص الجهاز الذي تعمل عليه الاختبارات لا يقرر نتيجتها
const disk = vi.hoisted(() => ({ bavail: 50, blocks: 100 }));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  statfs: async () => disk,
}));

let w: Awaited<ReturnType<typeof createWorld>>;
let signs: Signs;
beforeAll(async () => {
  w = await createWorld();
  signs = new Signs(w.db);
});
afterAll(() => w.close());

const FINE: readonly SignKey[] = ["background", "tasks", "backup", "restore_test"];
beforeEach(async () => {
  await w.owner.query("truncate system_signs, ledger_checks");
  for (const key of FINE) await signs.ok(key);
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const after = (ms: number) => alarmsNow(w.db, w.config, new Date(Date.now() + ms));
const ledgerCheck = (failures: number) =>
  w.owner.query(
    `insert into ledger_checks (day, started_at, finished_at, failures, results)
     values (current_date, now(), now(), $1, '[]')`,
    [failures],
  );

test("كل شيء بخير: 200 بلا رموز. وما يحتاج إنساناً: 503 ورمزه وحده، بلا دخول", async () => {
  const ask = () => w.call(null, "GET", "/api/health/alarms");
  const fine = await ask();
  expect([fine.statusCode, fine.json()]).toEqual([200, { alarms: [] }]);
  await ledgerCheck(2);
  const wrong = await ask();
  expect([wrong.statusCode, wrong.json()]).toEqual([503, { alarms: ["ledger_wrong"] }]);
});

test("سيرفر المهام سكت، ثم فاتت النسخة، ثم فات الشهر بلا تجربة استرجاع", async () => {
  expect(await after(4 * MINUTE)).toEqual([]);
  expect(await after(6 * MINUTE)).toEqual(["background_stopped"]);
  expect(await after(28 * HOUR)).toEqual(["background_stopped", "backup_late"]);
  expect(await after(36 * 24 * HOUR)).toContain("restore_untested");
});

test("خادم لم تُعمل له نسخة قط ينبه من يومه، ونسخة التدريب لا تنتظر نسخاً", async () => {
  await w.owner.query("delete from system_signs where key in ('backup', 'restore_test')");
  expect(await after(0)).toEqual(["backup_late", "restore_untested"]);
  expect(await alarmsNow(w.db, { ...w.config, TRAINING: true })).toEqual([]);
});

test("فشل عابر لا يوقظ أحداً، والمستمر يُحسب من أوله، وأول نجاح يمحوه", async () => {
  await signs.failed("tasks");
  await signs.failed("messages");
  expect(await after(10 * MINUTE)).toEqual(["background_stopped"]);
  const from = async () =>
    (await w.owner.query("select failing_since from system_signs where key = 'tasks'")).rows[0];
  const first = await from();
  await signs.failed("tasks");
  expect(await from()).toEqual(first);
  expect(await after(21 * MINUTE)).toEqual([
    "background_stopped",
    "tasks_failing",
    "messages_failing",
  ]);
  await signs.ok("tasks");
  await signs.ok("messages");
  expect(await after(21 * MINUTE)).toEqual(["background_stopped"]);
});

test("رصيد الرسائل القليل ينبه فوراً، وفحص الدفتر إذا فاتته ليلة", async () => {
  await signs.failed("messages_credit");
  await ledgerCheck(0);
  expect(await after(1000)).toEqual(["messages_credit_low"]);
  expect(await after(49 * HOUR)).toContain("ledger_unchecked");
});

test("القرص قارب أن يمتلئ", async () => {
  disk.bavail = 14;
  expect(await after(0)).toEqual(["disk_low"]);
  disk.bavail = 50;
  expect(await after(0)).toEqual([]);
});

test("أقسام السجلات قاربت أن تنتهي", async () => {
  const { rows } = await w.owner.query<{ name: string }>(
    "select to_char(now() + interval '2 months', '\"shipment_events_\"YYYY_MM') as name",
  );
  const part = rows[0]?.name;
  await w.owner.query(`alter table ${part} rename to not_ready`);
  expect(await after(0)).toEqual(["log_partitions_ending"]);
  await w.owner.query(`alter table not_ready rename to ${part}`);
});

test("مهمة فشلت أو علقت تظهر في نبضة سيرفرها، ونجاحها يمحو ذلك", async () => {
  const noted: [string, boolean][] = [];
  const background = new Background({ note: async (key, isOk) => void noted.push([key, isOk]) });
  let act = async () => {};
  background.add({ name: "one", everyMs: 5, run: () => act() });
  const tasksAfter = async (ms = 0) => {
    await new Promise((done) => setTimeout(done, 40));
    await background.beat(Date.now() + ms);
    return noted.at(-1);
  };
  const errors: string[] = [];
  background.start((_error, name) => errors.push(name));
  expect(await tasksAfter()).toEqual(["tasks", true]);
  act = () => Promise.reject(new Error("broken"));
  expect(await tasksAfter()).toEqual(["tasks", false]);
  expect(errors).toContain("one");
  let release = () => {};
  act = () => new Promise((done) => (release = done));
  await tasksAfter();
  act = async () => {};
  expect(await tasksAfter(31 * MINUTE)).toEqual(["tasks", false]);
  release();
  expect(await tasksAfter()).toEqual(["tasks", true]);
  await background.stop();
});

test("علامة كُتبت وساعة الخادم متقدمة لا تُسكت التنبيه حتى يأتي وقتها", async () => {
  const ahead = (key: SignKey, by: string) =>
    w.owner.query(`update system_signs set ok_at = now() + $2::interval where key = $1`, [key, by]);
  await ahead("backup", "1 minute");
  expect(await after(0)).toEqual([]);
  await ahead("backup", "2 hours");
  await ahead("background", "2 hours");
  expect(await after(0)).toEqual(["background_stopped", "backup_late"]);
});
