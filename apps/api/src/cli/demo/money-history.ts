/** يكتب مال الشحنات الموجودة كلها. تستعمله بيانات التجربة وقياس السرعة، بعد إنشاء الشحنات */
import { readFile } from "node:fs/promises";
import type { Client } from "pg";

/** يحتاج حساب المالك، لأن الأيام الماضية لا يكتبها السيرفر */
export async function addMoneyHistory(client: Client): Promise<void> {
  await client.query(await readFile(new URL("./money-history.sql", import.meta.url), "utf8"));
}
