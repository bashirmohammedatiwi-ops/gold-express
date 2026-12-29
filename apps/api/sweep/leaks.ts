/**
 * هل في الجواب شيء من شركة ليست له؟ يُعرف مما لا يتكرر: هاتف زبون أو تاجر، ورقم شحنة، وعلامة
 * كل اسم وملاحظة. شركة التوصيل ليست سراً: كل فرع يتصل بها.
 */
import type { LightMyRequestResponse } from "fastify";
import readXlsx from "read-excel-file/node";
import { owner } from "./company.ts";
import { idNamed } from "./ids.ts";
import { markedIn } from "./marks.ts";

const { rows } = await owner.query<{ word: string }>(
  `select number as word from shipments union select recipient_phone from shipments
   union select phone from merchants union select phone from users
   union select phone from merchant_members where phone is not null
   except select m.phone from merchants m join carriers c on c.merchant_id = m.id`,
);
const words = new Set(rows.map(({ word }) => word));
/** ما نرسله نحن في الفلاتر يعود في عنوان الملف وسجل التنزيل */
words.delete((await idNamed("number")) ?? "");
/** حسابات الفحص نفسها */
const OURS = /^0789100\d{4}$/;

/** ما في الجواب من كلام، ولو كان ملف Excel */
export async function textOf(response: LightMyRequestResponse): Promise<string> {
  const type = String(response.headers["content-type"]);
  if (!type.includes("spreadsheet")) return response.body;
  return JSON.stringify(await readXlsx(response.rawPayload));
}

export async function leaksIn(response: LightMyRequestResponse): Promise<string[]> {
  const text = await textOf(response);
  const found = new Set(text.match(/[A-Z\d-]{8,}/g) ?? []);
  return [...[...found].filter((word) => words.has(word) && !OURS.test(word)), ...markedIn(text)];
}
