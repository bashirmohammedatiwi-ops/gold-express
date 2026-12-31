import { afterAll, beforeAll, expect, test } from "vitest";
import { createWorld, type World } from "../../test/world.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

// بلا offset 0 قد تقرأ القاعدة كل ما يراه السائل من شحنات لتجيب عن أول خمسين صفاً: ثانيتان لمدير فرع
test("سياسة قراءة تسأل «هل أرى شحنته؟» أو قضيته تسأل عن كل صف وحده", async () => {
  const { rows } = await w.owner.query<{ policy: string; asks: number; alone: number }>(
    `select tablename || '.' || policyname as policy,
       regexp_count(qual, '(s|c)\\.id = \\w+\\.(shipment|case)_id')::int as asks,
       regexp_count(qual, '(s|c)\\.id = \\w+\\.(shipment|case)_id\\)\\s+OFFSET 0')::int as alone
     from pg_policies where cmd = 'SELECT' and qual ~ 'FROM (shipments s|cases c)\\M' order by 1`,
  );
  expect(rows.map(({ policy }) => policy)).toContain("shipment_changes.shipment_changes_read");
  expect(rows.map(({ policy }) => policy)).toContain("compensations.compensations_read");
  for (const { policy, asks, alone } of rows) expect(alone, policy).toBe(asks);
});

// بلا select حولها تعمل الدالة لكل صف: 200 م.ث لمدير إقليم يفتح الأكياس، و10 حين تُسأل فروعه مرة واحدة
test("سياسة قراءة تسأل من القارئ مرة واحدة، لا في كل صف", async () => {
  const { rows } = await w.owner.query<{ policy: string; asked: string }>(
    `select tablename || '.' || policyname as policy, one[1] as asked
     from pg_policies, regexp_matches(qual, '(?<!SELECT )app_\\w+\\([^)]*\\)', 'g') one
     where cmd in ('SELECT', 'ALL')`,
  );
  expect(rows).toEqual([]);
});
