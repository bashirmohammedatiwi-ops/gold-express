/** الفلاتر كما تُكتب في رأس الملف وفي السجل: بأسمائها لا بأرقامها */
import { maskPhone, normalizeIraqiMobile } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.ts";

const NAMES = {
  branch: sql`select name from branch_directory where id::text = `,
  region: sql`select name from regions where id::text = `,
  station: sql`select name from stations where id::text = `,
  merchant: sql`select name from merchants where id::text = `,
  store: sql`select name from stores where id::text = `,
  role: sql`select label as name from roles where key = `,
  reason: sql`select label as name from reasons where id::text = `,
  user: sql`select full_name as name from users where id::text = `,
};
interface Reference {
  of: keyof typeof NAMES;
  id: string | number;
}
/** الفلتر الذي لم يختره المستخدم قيمته undefined، ولا يُكتب */
export type Filter = readonly [label: string, value: string | Reference | undefined];

export const named = (of: Reference["of"], id: string | number | undefined) =>
  id === undefined ? undefined : { of, id };

/** نص البحث قد يكون هاتف زبون، فلا يبقى كاملاً في السجل */
export function searched(q: string | undefined): string | undefined {
  const phone = q === undefined ? null : normalizeIraqiMobile(q);
  return phone === null ? q : maskPhone(phone);
}

async function nameOf(tx: Tx, { of, id }: Reference): Promise<string> {
  const { rows } = await tx.execute<{ name: string }>(sql`${NAMES[of]}${String(id)}`);
  return rows[0]?.name ?? "خارج نطاقك";
}

export async function describeFilters(
  tx: Tx,
  filters: readonly Filter[],
): Promise<[label: string, value: string][]> {
  const described: [string, string][] = [];
  for (const [label, value] of filters) {
    if (value === undefined || value === "") continue;
    described.push([label, typeof value === "string" ? value : await nameOf(tx, value)]);
  }
  return described;
}
