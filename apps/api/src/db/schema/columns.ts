/** أعمدة تتكرر في أكثر من جدول */
import { CURRENCIES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, text, timestamp } from "drizzle-orm/pg-core";

export const instant = (name: string) => timestamp(name, { withTimezone: true });
export const createdAt = () => instant("created_at").notNull().defaultNow();
export const updatedAt = () =>
  instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/**
 * عملة السطر، من عملة العمل الجاري. سياسة العزل لا تُظهر غيرها في الاستعلام نفسه،
 * فلا يُجمع دينار مع دولار ولو نسي أحد شرط العملة. تتغير بـ inCurrency وحدها.
 */
export const currency = () =>
  text("currency", { enum: CURRENCIES }).notNull().default(sql`nullif(app_currency(), 'EVERY')`);
/** المبالغ أعداد صحيحة، بعملة سطرها أو بالدينار إذا لم تُكتب */
export const amount = (name: string) => bigint(name, { mode: "number" });

/** رقم قديم كما يصل من الماسح بعد `normalizeCode`: غير هذا لا يجده أحد */
export const isScannable = (column: AnyPgColumn) => sql`${column} !~ '[[:space:]٠-٩۰-۹a-z]'`;
