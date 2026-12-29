import { normalizeCode, type OwnPaperMatches, type ownPaperCheckBody } from "@dahab/shared";
import { and, eq, inArray, or } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";

export async function matchPapers(
  db: Db,
  member: Member,
  { storeId, codes }: z.output<typeof ownPaperCheckBody>,
): Promise<OwnPaperMatches> {
  const normalized = codes.map(normalizeCode);
  const refs = [...new Set([...codes, ...normalized])];
  const { number, oldNumber, reference } = shipments;
  const rows = await db.asMember(member, (tx) =>
    tx
      .select({ number, oldNumber, reference })
      .from(shipments)
      .where(
        and(
          shipmentsOfMember(member),
          storeId === null ? undefined : eq(shipments.storeId, storeId),
          or(inArray(number, normalized), inArray(oldNumber, normalized), inArray(reference, refs)),
        ),
      ),
  );
  // الوصل المشترك بين طردين لا يحسمه ترتيب الطباعة. قد يطابق الطلب الواحد أكثر من حقل.
  return codes.map((code, index) => {
    const read = normalized[index];
    const matches = rows.filter(
      (row) =>
        row.number === read ||
        row.oldNumber === read ||
        row.reference === code ||
        row.reference === read,
    );
    if (matches.length > 1) return { status: "many" };
    const [match] = matches;
    return match ? { status: "matched", number: match.number } : { status: "unknown" };
  });
}
