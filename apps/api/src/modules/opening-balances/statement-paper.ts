/** كشف التاجر بعد النقل على ورقة، لمن يوقّع عليها في الفرع بدل تطبيقه. ما دخل بالدفعة وحده */
import type { OpeningFields } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { type Db, elevated } from "../../db/client.ts";
import {
  branches,
  merchantDues,
  merchants,
  movedShipments,
  openingRows,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { IS_OPEN, inBranches } from "../../lib/scope.ts";
import type { OpeningPaper } from "../openings/papers/print-papers.ts";
import { lineOf } from "../openings/papers/review-papers.ts";
import { statementOf } from "./statement-store.ts";

export function statementPaper(db: Db, actor: Actor, merchantId: number): Promise<OpeningPaper> {
  return db.asActor(actor, async (tx) => {
    const [merchant] = await tx
      .select({ name: merchants.name, oldNumber: merchants.oldNumber })
      .from(merchants)
      .where(and(eq(merchants.id, merchantId), inBranches(actor, merchants.branchId)));
    if (!merchant) throw notFound("كشف الرصيد القديم");
    return elevated(tx, async () => {
      const found = await statementOf(tx, merchantId);
      if (!found) throw notFound("كشف الرصيد القديم");
      const { statement, opening } = found;
      const [branch] = await tx
        .select({ name: branches.name })
        .from(branches)
        .where(eq(branches.id, opening.branchId));
      const dues = await tx
        .select()
        .from(merchantDues)
        .where(
          and(
            eq(merchantDues.merchantId, merchantId),
            eq(merchantDues.kind, "opening"),
            eq(merchantDues.cashAt, opening.approvedAt),
          ),
        )
        .orderBy(asc(merchantDues.at), asc(merchantDues.id));
      const open = await tx
        .select({
          ...{ oldNumber: shipments.oldNumber, recipientName: shipments.recipientName },
          ...{ cash: shipments.codAmount, fee: shipments.fee },
        })
        .from(movedShipments)
        .innerJoin(shipments, eq(shipments.id, movedShipments.shipmentId))
        .where(
          and(
            ...[eq(movedShipments.openingId, opening.id), eq(shipments.merchantId, merchantId)],
            IS_OPEN,
          ),
        )
        .orderBy(asc(shipments.id));
      // يُحذف ملفها بعد 90 يوماً، وتبقى الورقة بلا هذا الجزء
      const disputes = await tx
        .select({ fields: openingRows.fields })
        .from(openingRows)
        .where(
          and(
            ...[eq(openingRows.openingId, opening.id), eq(openingRows.kind, "disputes")],
            sql`${openingRows.fields} ->> 'merchant' = ${merchant.oldNumber}`,
          ),
        );
      return {
        ...{ merchantName: merchant.name, oldNumber: merchant.oldNumber },
        ...{ branchName: branch?.name ?? "", openedAt: opening.approvedAt.toISOString() },
        balance: statement.balance,
        lines: dues.map(({ oldNumber, reason, at, cash, fee, amount }) => ({
          label: oldNumber ?? reason ?? "",
          ...{ day: at.toISOString(), cash, fee, net: amount },
        })),
        disputes: disputes.map(({ fields }) => lineOf(fields as OpeningFields["disputes"])),
        shipments: open.map((one) => ({
          ...one,
          oldNumber: one.oldNumber ?? "",
          fee: one.fee ?? 0,
        })),
      };
    });
  });
}
