import { addDays } from "@dahab/shared";
import { sql } from "drizzle-orm";

/** بداية اليوم في بغداد */
export const TODAY = sql`date_trunc('day', now(), 'Asia/Baghdad')`;
/** بداية هذا اليوم في بغداد، ونهايته بداية ما بعده */
export const startOf = (day: string) => sql`(${day}::date::timestamp at time zone 'Asia/Baghdad')`;
export const endOf = (day: string) => startOf(addDays(day, 1));
