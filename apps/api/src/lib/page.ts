/** حجم الدفعة في كل قائمة */
export const PAGE = 50;

/** تُقرأ PAGE + 1 من الصفوف، والصف الزائد يعني أن هناك دفعة بعدها */
export function pageOf<Row, Cursor>(rows: Row[], cursorOf: (row: Row) => Cursor) {
  const items = rows.slice(0, PAGE);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > PAGE && last ? cursorOf(last) : null };
}
