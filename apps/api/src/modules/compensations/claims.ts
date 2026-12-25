/** تعويضات قضية، كما تحتاجها القضية نفسها */
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { compensations } from "../../db/schema/index.ts";
import type { Claims } from "../cases/case-rules.ts";

export async function claimsOf(tx: Tx, caseId: number): Promise<Claims> {
  const rows = await elevated(tx, () =>
    tx
      .select({ status: compensations.status, paid: compensations.paidAmount })
      .from(compensations)
      .where(eq(compensations.caseId, caseId)),
  );
  return {
    pending: rows.some(({ status }) => ["proposed", "approved", "objected"].includes(status)),
    paid: rows.some(({ status, paid }) => paid > 0 && status !== "taken_back"),
  };
}
