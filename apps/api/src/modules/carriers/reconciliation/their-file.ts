/** كشف الشركة في ملف: تُعرف أعمدته بأسمائها، أو يختارها من رفعه مرة وتُحفظ لهذه الشركة */
import {
  isReadable,
  type ReconcileReceived,
  readStatement,
  STATEMENT_LIMITS,
  type StatementColumns,
  type StatementHeaders,
  type StatementLine,
  type StatementTable,
  statementTable,
} from "@dahab/shared";
import { invalidField } from "../../../lib/errors.ts";
import { TableReader } from "../../../lib/tables/table-reader.ts";
import type { CarrierRecord } from "../carrier-file.ts";

const reader = new TableReader();

export type TheirFile =
  { lines: StatementLine[]; headers: StatementHeaders | null } | { unread: ReconcileReceived };

export async function readTheirFile(
  bytes: Buffer,
  { merchantId, statementHeaders }: Pick<CarrierRecord, "merchantId" | "statementHeaders">,
  picked: StatementColumns | undefined,
): Promise<TheirFile> {
  const lines = await reader.lines(bytes, merchantId);
  const table = statementTable(lines, statementHeaders ?? {});
  if (table.rows.length === 0) throw invalidField("file", "الملف فارغ تحت العناوين");
  if (table.rows.length > STATEMENT_LIMITS.rows) {
    throw invalidField("file", `في الملف أكثر من ${STATEMENT_LIMITS.rows} سطر. اختر فترة أقصر`);
  }
  const columns = picked ?? table.columns;
  if (!isReadable(columns)) {
    return { unread: { id: null, headers: table.headers, columns: table.columns } };
  }
  const read = readStatement({ rows: table.rows, columns });
  if (read.problems.length > 0) throw invalidField("file", read.problems.join("، "));
  if (read.lines.length === 0) {
    throw invalidField("file", "لا رقم شحنة في أي سطر. تأكد من عمود رقم الشحنة");
  }
  return { lines: read.lines, headers: picked ? namesOf(table, picked) : null };
}

const namesOf = ({ headers }: StatementTable, columns: StatementColumns): StatementHeaders =>
  Object.fromEntries(
    Object.entries(columns).flatMap(([field, at]) => (headers[at] ? [[field, headers[at]]] : [])),
  );
