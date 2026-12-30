/** منتقي الزملاء للتحويل. التذكرة والقضية تحدّدان من يحق له الاستلام قبل البحث والترتيب. */
import { type CasePerson, simplify, writtenText } from "@dahab/shared";
import { and, asc, desc, eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../db/client.ts";
import { roles, users } from "../db/schema/index.ts";
import { escapeLike } from "./scope.ts";

export const colleaguesQuery = z.object({
  q: writtenText().max(100).optional(),
  selectedId: z.uuid().optional(),
});

const MOST_COLLEAGUES = 200;
// يعرض المنتقي ثلاثين اسماً، والاسم التالي يعني أن عليه تضييق البحث.
const SEARCH_COLLEAGUES = 31;

// كما يطابق منتقي التحويل: كل كلمة في الاسم أو الدور، بأي ترتيب.
const plain = (text: string) =>
  simplify(text.replace(/[ـً-ٰٟ]/g, ""))
    .replaceAll("ؤ", "و")
    .replace(/[ئی]/g, "ي")
    .replaceAll("ک", "ك");
const LETTERS = "أإآةى٫٬ؤئیک٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹";
function matchingColleagues(q: string | undefined) {
  if (!q) return undefined;
  const terms = [...new Set(plain(q).split(/\s+/).filter(Boolean))];
  if (!terms.length) return undefined;
  const words = sql`translate(regexp_replace(${users.fullName} || ' ' || ${roles.label}, '[ـً-ٰٟ]', '', 'g'), ${LETTERS}, ${plain(LETTERS)})`;
  const patterns = terms.map((term) => sql`${`%${escapeLike(term)}%`}`);
  return sql`${words} ilike all(array[${sql.join(patterns, sql`, `)}])`;
}

export async function colleaguesWhere(
  tx: Tx,
  eligible: SQL | undefined,
  q?: string,
  selectedId?: string,
): Promise<CasePerson[]> {
  return tx
    .select({ id: users.id, name: users.fullName, role: roles.label })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(and(eligible, matchingColleagues(q)))
    .orderBy(
      ...(selectedId ? [desc(eq(users.id, selectedId))] : []),
      asc(users.fullName),
      asc(users.id),
    )
    .limit(q === undefined ? MOST_COLLEAGUES : SEARCH_COLLEAGUES);
}
