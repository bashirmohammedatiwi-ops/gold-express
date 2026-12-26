/** ما وافق التاجر أن يرجع إليه عند التسليم. يبقى الاتفاق حتى تُسلَّم، أو يأخذها الزبون كلها */
import type { AmountKind, ComesBack } from "@dahab/shared";
import { and, asc, eq, gt, inArray, lte, ne } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { amountRequests, shipments } from "../../db/schema/index.ts";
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

const isAgreed = and(eq(amountRequests.status, "approved"), ne(amountRequests.kind, "amount"));

/** مبلغها قبل أول اتفاق ما زال قائماً */
export const wholeBefore = (tx: Tx, shipmentId: number): Promise<number | null> =>
  elevated(tx, async () => {
    const [first] = await tx
      .select({ before: amountRequests.before })
      .from(amountRequests)
      .where(and(eq(amountRequests.shipmentId, shipmentId), isAgreed))
      .orderBy(asc(amountRequests.id))
      .limit(1);
    return first?.before ?? null;
  });

/** أُلغيت الاتفاقات: كلها، أو ما لم يعلم به المندوب عندما سلّم. يعيد آخرها */
export async function dropAgreements(
  tx: Tx,
  shipmentId: number,
  since?: Date,
): Promise<AmountRow | null> {
  const dropped = await elevated(tx, () =>
    tx
      .update(amountRequests)
      .set({ status: "dropped", way: null })
      .where(
        and(
          eq(amountRequests.shipmentId, shipmentId),
          isAgreed,
          since && gt(amountRequests.answeredAt, since),
        ),
      )
      .returning(),
  );
  if (dropped.length === 0) return null;
  const wholeAmount = await wholeBefore(tx, shipmentId);
  await elevated(tx, () =>
    tx.update(shipments).set({ wholeAmount }).where(eq(shipments.id, shipmentId)),
  );
  return dropped.sort((a, b) => a.id - b.id).at(-1) ?? null;
}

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
          isAgreed,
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
