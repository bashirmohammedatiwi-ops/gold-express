/** حركة شحنات القائمة كلها، ورقةً ثانية في ملفها */
import { eventReason, type ShipmentEvent, STATUS_LABELS, shipmentEventLabel } from "@dahab/shared";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import { type Column, type Sheet, sheet } from "../../exports/document.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf, shipmentsInScope } from "../../lib/scope.ts";
import { withoutAmount } from "./shipment-view.ts";

type Move = Pick<ShipmentEvent, "type" | "status" | "reason" | "note" | "details"> & {
  number: string;
  at: Date;
  actorName: string | null;
  branchName: string | null;
};

const MOVES: Column<Move>[] = [
  { label: "رقم الشحنة", kind: "code", value: (m) => m.number },
  { label: "الوقت", kind: "moment", value: (m) => m.at.toISOString() },
  { label: "ما حدث", width: 26, value: shipmentEventLabel },
  { label: "الحالة بعده", width: 17, value: (m) => STATUS_LABELS[m.status] },
  { label: "من", value: (m) => m.actorName },
  { label: "الفرع", width: 16, value: (m) => m.branchName },
  { label: "السبب", value: eventReason },
  { label: "ملاحظة", width: 30, value: (m) => m.note },
];

/** أول most سطراً منها، شحنة بعد شحنة بترتيب القائمة */
export async function readMoves(
  tx: Tx,
  actor: Actor,
  numbers: readonly string[],
  most: number,
): Promise<Move[]> {
  if (numbers.length === 0 || most <= 0) return [];
  const rows = await tx
    .select({
      number: shipments.number,
      at: shipmentEvents.at,
      type: shipmentEvents.type,
      status: shipmentEvents.status,
      actorName: shipmentEvents.actorName,
      branchName: branchNameOf(shipmentEvents.branchId),
      reason: shipmentEvents.reason,
      note: shipmentEvents.note,
      details: shipmentEvents.details,
    })
    .from(shipments)
    .innerJoin(
      shipmentEvents,
      // الوقت يحصر القراءة في أقسام ما بعد إنشائها
      and(eq(shipmentEvents.shipmentId, shipments.id), gte(shipmentEvents.at, shipments.createdAt)),
    )
    .where(
      and(sql`${shipments.number} = any (${sql.param(numbers)}::text[])`, shipmentsInScope(actor)),
    )
    .orderBy(sql`${shipments.id} desc`, asc(shipmentEvents.id))
    .limit(most);
  // المبالغ تبقى في ورقة الشحنات، وهناك تُخفى عمّن لم يعدّها بعد
  return rows.map((row) => ({ ...row, details: withoutAmount(row.details) }));
}

export const movesSheet = (moves: Move[]): Sheet => sheet("حركة الشحنات", MOVES, moves);
