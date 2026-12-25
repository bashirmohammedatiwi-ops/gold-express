/** ما وُجد لتنبيه واحد: عدده، وأقدم ما فيه */
import type { BranchAlert } from "@dahab/shared";
import { sql } from "drizzle-orm";

/** ما يُعرض تحت كل تنبيه. البقية في قائمتها */
export const SHOWN = 5;

export type Entry = BranchAlert["first"][number];
export interface Finding {
  count: number;
  first: Entry[];
}

export const listed = (entries: Entry[]): Finding => ({
  count: entries.length,
  first: entries.slice(0, SHOWN),
});

/** صف زائد عن المعروض يحمل العدد الكلي، فلا يُقرأ الجدول مرتين */
export const TOTAL = sql<number>`(count(*) over ())::int`;
export const counted = (rows: (Entry & { total: number })[]): Finding => ({
  count: rows[0]?.total ?? 0,
  first: rows.map(({ id, label }) => ({ id, label })),
});

export const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
