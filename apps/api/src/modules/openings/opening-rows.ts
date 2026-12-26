/** أسطر ملفات الدفعة، وقراءتها بنوعها */
import type { OpeningFields, OpeningFileKind } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { openingRows, type openings } from "../../db/schema/index.ts";

export type OpeningRecord = typeof openings.$inferSelect;
export interface FileRow<K extends OpeningFileKind> {
  line: number;
  fields: OpeningFields[K];
  number: string | null;
  trackingToken: string | null;
  /** يُملأ عند الفحص، ويُحفظ مع السطر */
  problem: string | null;
  price: number | null;
}
export type FileRows = { [K in OpeningFileKind]: FileRow<K>[] };

/** سطر من القاعدة بنوع ملفه. نتيجة فحصه السابقة لا تُقرأ، فالفحص يعيدها */
export const readable = <K extends OpeningFileKind>({
  line,
  fields,
  number,
  trackingToken,
}: typeof openingRows.$inferSelect): FileRow<K> => ({
  ...{ line, number, trackingToken, problem: null, price: null },
  fields: fields as OpeningFields[K],
});

/** ما قُرئت خاناته. وما لم تُقرأ مرفوض من رفعه، ولا يتغير حتى يُرفع غيره */
export async function readableRows(tx: Tx, openingId: number): Promise<FileRows> {
  const rows = await tx
    .select()
    .from(openingRows)
    .where(and(eq(openingRows.openingId, openingId), sql`${openingRows.fields} is not null`))
    .orderBy(asc(openingRows.line));
  const of = <K extends OpeningFileKind>(kind: K): FileRow<K>[] =>
    rows.filter((row) => row.kind === kind).map((row) => readable<K>(row));
  return {
    merchants: of("merchants"),
    staff: of("staff"),
    shipments: of("shipments"),
    dues: of("dues"),
    disputes: of("disputes"),
  };
}

/** يحفظ نتيجة الفحص. ما رُفض لأن خاناته لا تُقرأ يبقى سببه */
export async function saveProblems(tx: Tx, openingId: number, rows: FileRows): Promise<void> {
  const values = Object.entries(rows).flatMap(([kind, list]) =>
    list.map(({ line, problem, price }) => ({ kind, line, problem, price })),
  );
  await tx.execute(sql`
    update opening_rows r set problem = v.problem, price = v.price
    from jsonb_to_recordset(${JSON.stringify(values)}::jsonb)
      as v (kind text, line integer, problem text, price bigint)
    where r.opening_id = ${openingId} and r.kind = v.kind and r.line = v.line
      and (r.problem, r.price) is distinct from (v.problem, v.price)`);
}
