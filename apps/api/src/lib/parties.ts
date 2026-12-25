/** مالك الفرع وجهة العمل */
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { onlyRow, type Tx } from "../db/client.ts";
import { branchOwnerships, parties } from "../db/schema/index.ts";

async function companyId(tx: Tx): Promise<number> {
  const rows = await tx.select({ id: parties.id }).from(parties).where(eq(parties.kind, "company"));
  return onlyRow(rows).id;
}

/** كل فرع جديد تملكه الشركة */
export async function startOwnership(tx: Tx, branchId: number): Promise<void> {
  await tx.insert(branchOwnerships).values({ branchId, partyId: await companyId(tx) });
}

/** من يعمل لديه موظف هذا المكان: مالك الفرع الآن، أو الشركة لمن يعمل فوق الفروع */
export async function employerAt(tx: Tx, branchId: number | null): Promise<number> {
  if (branchId === null) return companyId(tx);
  const now = new Date();
  const rows = await tx
    .select({ partyId: branchOwnerships.partyId })
    .from(branchOwnerships)
    .where(
      and(
        eq(branchOwnerships.branchId, branchId),
        lte(branchOwnerships.startsAt, now),
        or(isNull(branchOwnerships.endsAt), gt(branchOwnerships.endsAt, now)),
      ),
    );
  return onlyRow(rows).partyId;
}
