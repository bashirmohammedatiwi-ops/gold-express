import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createWorld, type World } from "../../test/world.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

// القاعدة يُعاد تشغيلها مع كل تحديث لها، وفي تلك اللحظة طلبات في منتصفها
test("اتصال ينقطع بين استعلامين يُفشل طلبه وحده، والسيرفر يكمل", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const cut = w.db.asSystem(async (tx) => {
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    await w.owner.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());
    await tx.execute(sql`select 1`);
  });
  await expect(cut).rejects.toThrow();
  await expect(w.db.ping()).resolves.toBeUndefined();
  logged.mockRestore();
});
