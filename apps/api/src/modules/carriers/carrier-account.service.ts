/** حساب الشركة: بنوده، وحسم المختلف عليه، وما ضاع عندها، والتسوية بالصافي */
import type {
  CarrierLineFilter,
  CarrierSettlement,
  carrierLinesQuery,
  carrierLossBody,
  carrierSettleBody,
  carrierVerdictBody,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, lt, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierLines, carrierSettlements, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { type CarrierRecord, carrierOf, parcelOf } from "./carrier-file.ts";
import {
  addLine,
  IS_UNSETTLED,
  type LineRow,
  lineOf,
  onlyLine,
  postCarrier,
  saveLine,
} from "./carrier-money.ts";
import { assertOffice, charges, decides, seesMoney, settles } from "./carrier-rights.ts";
import { settleCarrier, settlementView } from "./carrier-settlement.ts";

const FILTERS: Record<CarrierLineFilter, SQL | undefined> = {
  open: and(IS_UNSETTLED, eq(carrierLines.isDisputed, false)),
  disputed: and(IS_UNSETTLED, eq(carrierLines.isDisputed, true)),
  settled: isNotNull(carrierLines.settlementId),
};

export class CarrierAccountService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  lines(
    actor: Actor,
    carrierId: number,
    { filter, settlementId, cursor }: z.output<typeof carrierLinesQuery>,
    size = PAGE,
  ) {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, async (tx) => {
      await carrierOf(tx, carrierId);
      const rows = await elevated(tx, () =>
        tx
          .select({ line: carrierLines, number: shipments.number })
          .from(carrierLines)
          .innerJoin(shipments, eq(shipments.id, carrierLines.shipmentId))
          .where(
            and(
              eq(carrierLines.carrierId, carrierId),
              FILTERS[filter],
              settlementId ? eq(carrierLines.settlementId, settlementId) : undefined,
              cursor ? lt(carrierLines.id, cursor) : undefined,
            ),
          )
          .orderBy(desc(carrierLines.id))
          .limit(size + 1),
      );
      const page = pageOf(rows, ({ line }) => line.id, size);
      return {
        nextCursor: page.nextCursor,
        items: page.items.map(({ line, number }) => ({
          ...{ id: line.id, at: line.at.toISOString(), kind: line.kind, number },
          ...{ cash: line.cash, fee: line.fee, amount: line.amount, saidCash: line.saidCash },
          ...{ isDisputed: line.isDisputed, settlementId: line.settlementId },
        })),
      };
    });
  }

  settlements(
    actor: Actor,
    carrierId: number,
    size = PAGE,
  ): Promise<{ items: CarrierSettlement[] }> {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, async (tx) => {
      await carrierOf(tx, carrierId);
      const rows = await elevated(tx, () =>
        tx
          .select()
          .from(carrierSettlements)
          .where(eq(carrierSettlements.carrierId, carrierId))
          .orderBy(desc(carrierSettlements.id))
          .limit(size),
      );
      return { items: rows.map(settlementView) };
    });
  }

  /** برقمنا: يبقى السطر كما هو. برقمها: يتغير ما عليها، والفرق علينا أو أمانة للزبون */
  decide(
    actor: Actor,
    lineId: number,
    { verdict, note }: z.output<typeof carrierVerdictBody>,
    meta: RequestMeta,
  ): Promise<void> {
    assertOffice(decides(actor));
    return this.#db.asActor(actor, async (tx) => {
      const { row, line } = await lockLine(tx, lineId);
      if (!line.isDisputed || line.saidCash === null || line.voidAt) {
        throw new AppError(409, "not_disputed", "هذا السطر لا ينتظر حسماً");
      }
      const carrier = await carrierOf(tx, line.carrierId);
      const more = line.saidCash - line.cash;
      await saveLine(tx, lineId, {
        ...{ isDisputed: false, decidedByName: actor.fullName },
        ...(verdict === "theirs" && { cash: line.saidCash, amount: line.amount + more }),
      });
      if (verdict === "theirs") await acceptTheirs(tx, actor, { row, carrier, more, note });
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.amount_decided" },
        entity: { id: carrier.merchantId, label: carrier.name },
        after: { shipment: row.number, ours: line.cash, theirs: line.saidCash, verdict, note },
      });
    });
  }

  /** أُعلن ضياعها وهي بعهدتها، فتتحمل ما عوّضنا به صاحبها أو ما اتُفق عليه */
  chargeLoss(
    actor: Actor,
    carrierId: number,
    { number, amount, note }: z.output<typeof carrierLossBody>,
    meta: RequestMeta,
  ): Promise<void> {
    assertOffice(charges(actor));
    return this.#db.asActor(actor, async (tx) => {
      const carrier = await carrierOf(tx, carrierId);
      const [row] = await elevated(tx, () =>
        tx.select().from(shipments).where(eq(shipments.number, number)).for(SHIPMENT_LOCK),
      );
      if (!row) throw notFound("الشحنة");
      const parcel = await parcelOf(tx, row.id);
      if (row.status !== "lost" || parcel?.carrierId !== carrierId || !parcel.confirmedAt) {
        throw new AppError(409, "not_lost_there", "لم يُعلن ضياعها وهي بعهدة هذه الشركة");
      }
      const known = await lineOf(tx, row.id, "lost");
      const relieved = await lineOf(tx, row.id, "lost_relieved");
      if (known && (!relieved || relieved.id < known.id)) {
        throw new AppError(409, "already_charged", "حُسبت عليها من قبل");
      }
      const at = new Date();
      await addLine(tx, row, { kind: "lost", carrierId, amount, at });
      await postCarrier(
        tx,
        row,
        { kind: "carrier_charged", carrierId, change: amount, at, actor },
        { account: "compensation_recovery", change: amount },
        note,
      );
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.loss_charged" },
        entity: { id: carrierId, label: carrier.name },
        after: { shipment: number, amount, note },
      });
    });
  }

  settle(
    actor: Actor,
    carrierId: number,
    input: z.output<typeof carrierSettleBody>,
    meta: RequestMeta,
  ): Promise<CarrierSettlement> {
    assertOffice(settles(actor));
    return this.#db.asActor(actor, (tx) => settleCarrier(tx, actor, carrierId, input, meta));
  }
}

async function lockLine(tx: Tx, id: number): Promise<{ row: ShipmentRow; line: LineRow }> {
  const [seen] = await elevated(tx, () =>
    tx
      .select({ shipmentId: carrierLines.shipmentId })
      .from(carrierLines)
      .where(eq(carrierLines.id, id)),
  );
  if (!seen) throw notFound("السطر");
  const row = await elevated(tx, async () =>
    onlyRow(
      await tx.select().from(shipments).where(eq(shipments.id, seen.shipmentId)).for(SHIPMENT_LOCK),
    ),
  );
  return { row, line: await onlyLine(tx, id) };
}

async function acceptTheirs(
  tx: Tx,
  actor: Actor,
  about: { row: ShipmentRow; carrier: CarrierRecord; more: number; note: string },
): Promise<void> {
  const { row, carrier, more, note } = about;
  await postCarrier(
    tx,
    row,
    {
      ...{ kind: "carrier_difference", carrierId: carrier.merchantId, change: more },
      ...{ at: new Date(), actor },
    },
    more > 0
      ? { account: "customer_deposit", change: more }
      : { account: "difference_expense", change: -more },
    note,
  );
  if (more < 0) return;
  // الزيادة ليست لنا ولا للتاجر حتى تُعرف: لها قضية كأي فائض
  await openCashCase(tx, {
    ...{ subject: { shipmentId: row.id }, branchId: row.currentBranchId, difference: more },
    ...{ holder: { id: null, name: carrier.name }, actor, note },
  });
}
