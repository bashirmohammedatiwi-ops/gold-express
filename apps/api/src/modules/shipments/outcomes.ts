/** ما صارت إليه كل شحنة. الشرط نفسه في القائمة وفي التقرير، فيفتح كل رقم شحناته */
import type { Outcome } from "@dahab/shared";
import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

interface Counted {
  status: AnyPgColumn;
  direction: AnyPgColumn;
  attemptFailedAt: AnyPgColumn;
}

export function outcomesOf({ status, direction, attemptFailedAt }: Counted): Record<Outcome, SQL> {
  const open = sql`${status} in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`;
  const forward = sql`${open} and ${direction} = 'forward'`;
  return {
    delivered: sql`${status} = 'delivered'`,
    partial: sql`${status} = 'partially_delivered'`,
    returned: sql`${status} = 'returned'`,
    returning: sql`(${open} and ${direction} = 'return')`,
    failed: sql`(${forward} and ${attemptFailedAt} is not null)`,
    waiting: sql`(${forward} and ${attemptFailedAt} is null)`,
    dropped: sql`${status} in ('cancelled', 'lost')`,
  };
}
