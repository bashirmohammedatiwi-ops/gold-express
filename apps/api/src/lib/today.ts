import { sql } from "drizzle-orm";

/** بداية اليوم في بغداد */
export const TODAY = sql`date_trunc('day', now(), 'Asia/Baghdad')`;
