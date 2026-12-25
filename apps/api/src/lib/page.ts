/** حجم الدفعة في كل قائمة */
export const PAGE = 50;

/** تُقرأ size + 1 من الصفوف، والصف الزائد يعني أن هناك دفعة بعدها */
export function pageOf<Row, Cursor>(rows: Row[], cursorOf: (row: Row) => Cursor, size = PAGE) {
  const items = rows.slice(0, size);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > size && last ? cursorOf(last) : null };
}
