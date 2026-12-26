/** أعمدة تتكرر في أكثر من جدول */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, timestamp } from "drizzle-orm/pg-core";

export const instant = (name: string) => timestamp(name, { withTimezone: true });
export const createdAt = () => instant("created_at").notNull().defaultNow();
export const updatedAt = () =>
  instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** المبالغ أعداد صحيحة بالدينار */
export const amount = (name: string) => bigint(name, { mode: "number" });

/** رقم قديم كما يصل من الماسح بعد `normalizeCode`: غير هذا لا يجده أحد */
export const isScannable = (column: AnyPgColumn) => sql`${column} !~ '[[:space:]٠-٩۰-۹a-z]'`;
