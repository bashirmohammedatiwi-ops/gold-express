/** شحنات وهمية لأيام متتالية آخرها اليوم. تستعملها بيانات التجربة وقياس السرعة */
import { readFile } from "node:fs/promises";
import { shipmentNumber } from "@dahab/shared";
import type { Client } from "pg";
import { onlyRow } from "../../db/client.ts";

const DAY_MS = 86_400_000;
const baghdadDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" });

/** أرقام متتالية من عداد الشحنات نفسه */
async function reserveNumbers(client: Client, count: number): Promise<string[]> {
  const { rows } = await client.query<{ last: string }>(
    `select setval('shipment_number_seq', nextval('shipment_number_seq') + $1 - 1) as last`,
    [count],
  );
  const last = Number(onlyRow(rows).last);
  return Array.from({ length: count }, (_, i) => shipmentNumber(last - count + 1 + i));
}

/** يحتاج حساب المالك، لأن الأيام الماضية لا يكتبها السيرفر */
export async function addShipmentDays(client: Client, days: number, perDay: number): Promise<void> {
  const fill = await readFile(new URL("./shipment-day.sql", import.meta.url), "utf8");
  const dayBefore = (ago: number) => baghdadDay.format(Date.now() - ago * DAY_MS);
  await client.query("select ensure_partitions($1::date, $2)", [
    dayBefore(days - 1),
    Math.ceil(days / 28) + 1,
  ]);
  // العشوائي نفسه في كل تشغيل
  await client.query("select setseed(0.42)");
  for (let ago = days - 1; ago >= 0; ago--) {
    await client.query("begin");
    await client.query(
      `create temp table demo_numbers on commit drop as
        select * from unnest($1::text[]) with ordinality as n (number, position)`,
      [await reserveNumbers(client, perDay)],
    );
    // واحدة بعد أخرى: إرسالها معاً يجعل القاعدة تختار خططاً بطيئة بعد أول يوم
    for (const statement of fill.replaceAll(":day", `'${dayBefore(ago)}'`).split(/;\n/)) {
      await client.query(statement);
    }
    await client.query("commit");
  }
  await client.query("analyze shipments, shipment_events, branch_days");
}

/** مناطق المندوبين ورحلات الفروع وغيرها من عملها. مرة واحدة بعد الأيام كلها */
export async function addBranchWork(client: Client): Promise<void> {
  await client.query(await readFile(new URL("./branch-work.sql", import.meta.url), "utf8"));
}
