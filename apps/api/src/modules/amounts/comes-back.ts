/** ما وافق التاجر أن يرجع إليه عند التسليم. يبقى الاتفاق حتى تُسلَّم، أو يأخذها الزبون كلها */
import type { AmountKind, ComesBack } from "@dahab/shared";
import { and, asc, eq, inArray, lte, ne } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { amountRequests } from "../../db/schema/index.ts";
import type { AmountRow } from "./amount-file.ts";

export function comesBackOf({
  kind,
  backPieces: pieces,
  backWhat: what,
}: Pick<AmountRow, "kind" | "backPieces" | "backWhat">): ComesBack | null {
  return kind === "amount" || pieces === null || what === null ? null : { kind, pieces, what };
}
/** أعمدة الطلب لما يرجع */
export const backColumns = (back: ComesBack | null) => ({
  kind: (back?.kind ?? "amount") as AmountKind,
  backPieces: back?.pieces ?? null,
  backWhat: back?.what ?? null,
});

/** آخر اتفاق لكل شحنة. knownAt لما سجله المندوب بلا إنترنت: ما وُوفق عليه بعدها لم يعرفه */
export async function agreedBacks(
  tx: Tx,
  shipmentIds: number[],
  knownAt?: Date,
): Promise<Map<number, AmountRow>> {
  if (shipmentIds.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select()
      .from(amountRequests)
      .where(
        and(
          inArray(amountRequests.shipmentId, shipmentIds),
          eq(amountRequests.status, "approved"),
          ne(amountRequests.kind, "amount"),
          knownAt && lte(amountRequests.answeredAt, knownAt),
        ),
      )
      .orderBy(asc(amountRequests.id)),
  );
  return new Map(rows.map((row) => [row.shipmentId, row]));
}

export const agreedBack = async (
  tx: Tx,
  shipmentId: number,
  knownAt?: Date,
): Promise<AmountRow | null> =>
  (await agreedBacks(tx, [shipmentId], knownAt)).get(shipmentId) ?? null;
