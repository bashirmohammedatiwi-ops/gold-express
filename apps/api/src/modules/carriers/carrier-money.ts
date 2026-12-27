/** الحساب بيننا وبين الشركة: أسطره، ومجاميعه، وما في طريقه إليها */
import {
  type CarrierLineKind,
  type CarrierMoney,
  carrierExposure,
  type EntryKind,
  type Line,
} from "@dahab/shared";
import { and, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierLines, carrierParcels, merchantDues, shipments } from "../../db/schema/index.ts";
import type { Signer } from "../../lib/actor.ts";
import { postEntry } from "../../lib/ledger.ts";
import { IS_READY, UNPAID } from "../payouts/dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { IS_WITH_CARRIER } from "./carrier-file.ts";

export type LineRow = typeof carrierLines.$inferSelect;
export const IS_UNSETTLED = and(isNull(carrierLines.settlementId), isNull(carrierLines.voidAt));

const total = (what: PgColumn, where: SQL = sql`true`) =>
  sql<number>`coalesce(sum(${what}) filter (where ${where}), 0)`.mapWith(Number);

/** يُقرأ لكل الشركات معاً في القائمة، وللواحدة في ملفها */
export async function moneyOf(tx: Tx, ids: number[]): Promise<Map<number, CarrierMoney>> {
  if (ids.length === 0) return new Map();
  const agreed = sql`not ${carrierLines.isDisputed}`;
  const delivered = sql`${carrierLines.kind} = 'delivery' and ${agreed}`;
  const { theirs, ours } = await elevated(tx, async () => ({
    theirs: await tx
      .select({
        id: carrierLines.carrierId,
        cash: total(carrierLines.cash, delivered),
        fee: total(carrierLines.fee, delivered),
        owed: total(carrierLines.amount, agreed),
        disputed: total(carrierLines.amount, sql`${carrierLines.isDisputed}`),
      })
      .from(carrierLines)
      .where(and(inArray(carrierLines.carrierId, ids), IS_UNSETTLED))
      .groupBy(carrierLines.carrierId),
    ours: await tx
      .select({
        id: merchantDues.merchantId,
        cash: total(merchantDues.cash),
        carried: total(merchantDues.amount, eq(merchantDues.kind, "carrier_settled")),
        amount: total(merchantDues.amount),
      })
      .from(merchantDues)
      .where(and(inArray(merchantDues.merchantId, ids), UNPAID, IS_READY))
      .groupBy(merchantDues.merchantId),
  }));
  return new Map(
    ids.map((id) => {
      const they = theirs.find((row) => row.id === id);
      const we = ours.find((row) => row.id === id);
      const theirCash = they?.cash ?? 0;
      const theirFee = they?.fee ?? 0;
      const theyOwe = they?.owed ?? 0;
      const ourCash = we?.cash ?? 0;
      const weOwe = we?.amount ?? 0;
      const carried = we?.carried ?? 0;
      return [
        id,
        {
          ...{ theirCash, theirFee, theyOwe, other: theyOwe - (theirCash - theirFee) },
          ...{ ourCash, ourFee: ourCash + carried - weOwe, carried, weOwe },
          disputed: they?.disputed ?? 0,
        },
      ];
    }),
  );
}

export async function onTheWayOf(tx: Tx, ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({ id: carrierParcels.carrierId, amount: total(shipments.codAmount) })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(and(inArray(carrierParcels.carrierId, ids), IS_WITH_CARRIER))
      .groupBy(carrierParcels.carrierId),
  );
  return new Map(rows.map(({ id, amount }) => [id, amount]));
}

/** كم بلغت من حدها. المختلف عليه دين حتى يُحسم */
export async function exposureOf(tx: Tx, id: number): Promise<number> {
  const money = (await moneyOf(tx, [id])).get(id);
  const onTheWay = (await onTheWayOf(tx, [id])).get(id) ?? 0;
  return carrierExposure((money?.theyOwe ?? 0) + (money?.disputed ?? 0), onTheWay);
}

interface NewLine {
  kind: CarrierLineKind;
  carrierId: number;
  amount: number;
  cash?: number;
  fee?: number;
  at: Date;
}
/** ما كان صفراً لا يدخل الحساب */
export async function addLine(tx: Tx, row: ShipmentRow, line: NewLine): Promise<void> {
  if (line.amount === 0 && !line.cash) return;
  await elevated(tx, () =>
    tx.insert(carrierLines).values({ ...line, shipmentId: row.id, branchId: row.currentBranchId }),
  );
}
export const saveLine = (tx: Tx, id: number, values: Partial<typeof carrierLines.$inferInsert>) =>
  elevated(tx, () => tx.update(carrierLines).set(values).where(eq(carrierLines.id, id)));

/** آخر سطر من هذا النوع لم يُلغَ */
export async function lineOf(
  tx: Tx,
  shipmentId: number,
  kind: CarrierLineKind,
): Promise<LineRow | null> {
  const [line] = await elevated(tx, () =>
    tx
      .select()
      .from(carrierLines)
      .where(
        and(
          eq(carrierLines.shipmentId, shipmentId),
          eq(carrierLines.kind, kind),
          isNull(carrierLines.voidAt),
        ),
      )
      .orderBy(desc(carrierLines.id))
      .limit(1)
      .for("update"),
  );
  return line ?? null;
}

/** ما لم يُسوَّ يُلغى. وما سُوّي يُكتب عكسه لتأخذه الشركة في التسوية القادمة */
export async function takeBackLine(
  tx: Tx,
  row: ShipmentRow,
  line: LineRow,
  kind: CarrierLineKind,
  at: Date,
): Promise<void> {
  if (line.settlementId === null) return saveLine(tx, line.id, { voidAt: at }).then(() => {});
  await addLine(tx, row, { kind, carrierId: line.carrierId, amount: -line.amount, at });
}

/** قيد عن شحنة عند الشركة. change ما يزيد به ما عليها، ومقابله في حساب الفرع */
export const postCarrier = (
  tx: Tx,
  row: ShipmentRow,
  entry: { kind: EntryKind; carrierId: number; change: number; at: Date; actor: Signer | null },
  against: Pick<Line, "account" | "change">,
  note: string | null = null,
) =>
  postEntry(tx, {
    ...{ kind: entry.kind, at: entry.at, actor: entry.actor, note },
    ...{ branchId: row.currentBranchId, shipmentId: row.id },
    lines: [
      { account: "carrier_due", merchantId: entry.carrierId, change: entry.change },
      { ...against, branchId: row.currentBranchId },
    ],
  });

export const onlyLine = (tx: Tx, id: number): Promise<LineRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.select().from(carrierLines).where(eq(carrierLines.id, id)).for("update")),
  );
