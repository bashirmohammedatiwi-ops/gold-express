/** ما يقوله التاجر عن راجع: عند استلامه، أو بعد أن أُكد باسم كُتب بلا تطبيق */
import { objectionEnds, RETURN_FLAWS, type ReturnFlaw } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { handoverItems, shipments } from "../../db/schema/index.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import type { HandoverFile } from "./handover-items.ts";

export interface Flaw {
  number: string;
  flaw: ReturnFlaw;
  note: string | null;
}

/** يُكتب في الكشف، وتُفتح قضية فيها من كان الراجع معه، فيُسأل هو أولاً */
export async function reportFlaw(
  tx: Tx,
  file: HandoverFile,
  row: ShipmentRow,
  { flaw, note }: Flaw,
  by: string,
): Promise<void> {
  await elevated(tx, () =>
    tx
      .update(handoverItems)
      .set({ flaw, note })
      .where(and(eq(handoverItems.handoverId, file.id), eq(handoverItems.shipmentId, row.id))),
  );
  if ((await openCasesOf(tx, row.id, ["return_damaged"])).length > 0) return;
  const { courierId, courierName } = file;
  const said = `قال ${by} عن الراجع: ${RETURN_FLAWS[flaw]}`;
  const carried = courierName ? `كان مع المندوب ${courierName}` : "سُلّم في الفرع";
  await openShipmentCase(tx, row, {
    ...{ kind: "return_damaged", actor: null, branchId: file.branchId },
    note: [said, note, carried].filter(Boolean).join("، "),
    holder: courierId ? { id: courierId, name: courierName ?? "" } : undefined,
  });
}

/** أكده موظف باسم كُتب، فلصاحبه أن يقول غير ذلك حتى تنتهي مدته */
export async function objectTo(tx: Tx, file: HandoverFile, said: Flaw, by: string): Promise<void> {
  const isOpen =
    file.kind === "return" &&
    file.endedAt !== null &&
    file.confirmedByMember === null &&
    objectionEnds(file.endedAt) > new Date();
  if (file.status !== "done" || !isOpen) {
    throw new AppError(409, "objection_closed", "انتهت مدة الاعتراض على هذا الراجع. اتصل بنا");
  }
  await elevated(tx, async () => {
    const [found] = await tx
      .select({ row: shipments })
      .from(shipments)
      .innerJoin(handoverItems, eq(handoverItems.shipmentId, shipments.id))
      .where(
        and(
          eq(handoverItems.handoverId, file.id),
          eq(shipments.number, said.number),
          isNull(handoverItems.flaw),
        ),
      )
      .for(SHIPMENT_LOCK, { of: shipments });
    if (!found) throw notFound("الشحنة");
    await reportFlaw(tx, file, found.row, said, by);
  });
}
