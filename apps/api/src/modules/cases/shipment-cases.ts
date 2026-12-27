/** قضايا تفتحها الشحنة نفسها وتغلقها: بلاغ فقدان، أو تلف عند الباب، أو ظهورها بعد البحث */
import { type CaseKind, DELIVERED_STATUSES, shipmentValue } from "@dahab/shared";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, movedShipments, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { moveClaims } from "../compensations/move-claims.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { openCase, type Who } from "./case-file.ts";

/** مفقودة الآن والبحث عنها جارٍ */
export const IS_MISSING = sql<boolean>`exists (select 1 from ${cases}
  where ${cases.shipmentId} = ${shipments.id} and ${cases.kind} = 'missing'
    and ${cases.closedAt} is null)`;

/** تُقرأ بصلاحية النظام: قد يفتحها فرع ويراها غيره */
export const openCasesOf = (tx: Tx, shipmentId: number, kinds: readonly CaseKind[]) =>
  elevated(tx, () =>
    tx
      .select()
      .from(cases)
      .where(
        and(
          eq(cases.shipmentId, shipmentId),
          inArray(cases.kind, [...kinds]),
          isNull(cases.closedAt),
        ),
      )
      .orderBy(cases.id),
  );

interface AboutShipment {
  kind: CaseKind;
  actor: Who;
  note: string;
  /** null إذا كان موظف إدارة أو إقليم، فتُفتح في الفرع الذي هي فيه */
  branchId?: number | null;
  /** من كانت معه، إذا لم تعد الشحنة نفسها تقوله */
  holder?: Holder;
}
interface Holder {
  id: string | null;
  name: string;
}

export async function openShipmentCase(
  tx: Tx,
  row: ShipmentRow,
  { kind, actor, note, branchId, holder = holderOf(row) }: AboutShipment,
): Promise<number> {
  const [open] = await openCasesOf(tx, row.id, [kind]);
  if (open) throw new AppError(409, "already_reported", `لها قضية مفتوحة رقمها ${open.id}`);
  const here = branchId ?? row.nextBranchId ?? row.currentBranchId;
  const other = [row.currentBranchId, row.originBranchId, row.destinationBranchId].find(
    (id) => id !== null && id !== here,
  );
  return openCase(tx, {
    kind,
    shipmentId: row.id,
    merchantId: row.merchantId,
    branchId: here,
    otherBranchId: other ?? null,
    holder,
    value: shipmentValue(row),
    note: kind === "missing" ? [note, await oldPayment(tx, row)].filter(Boolean).join(". ") : note,
    actor,
  });
}

/** شحنة منقولة قد يكون ثمنها دُفع: من يعوّض عن فقدها يعرف ذلك قبل أن يقرر */
async function oldPayment(tx: Tx, { id, oldNumber }: ShipmentRow): Promise<string | null> {
  if (oldNumber === null) return null;
  const [moved] = await elevated(tx, () =>
    tx
      .select({ maybePaid: movedShipments.maybePaid })
      .from(movedShipments)
      .where(eq(movedShipments.shipmentId, id)),
  );
  return moved?.maybePaid ?? null;
}

/** من نفّذ العملية قد يكون المندوب الذي بعهدته، ومن سلّمها يبقى طرفاً فيها */
function holderOf(row: ShipmentRow): Holder {
  if (row.holderUserId) return { id: row.holderUserId, name: row.holderName ?? "" };
  if (DELIVERED_STATUSES.some((status) => status === row.status) && row.courierId) {
    return { id: row.courierId, name: row.courierName ?? "" };
  }
  return { id: null, name: "مخزن الفرع" };
}

/** ظهرت أمام الماسح. لا أثر له إذا لم تكن لها قضية */
export const closeMissing = (tx: Tx, shipmentId: number) => closeFound(tx, shipmentId, "missing");
async function closeFound(tx: Tx, shipmentId: number, kind: CaseKind): Promise<void> {
  const { rows } = await tx.execute<{ id: number | null }>(
    sql`select close_found_case(${shipmentId}::bigint, ${kind}) as id`,
  );
  const { id } = onlyRow(rows);
  if (id !== null) await moveClaims(tx, id);
}

/** ما يقوله المندوب عند الباب ويحتاج من يعمل عليه */
const AT_THE_DOOR: Partial<Record<string, CaseKind>> = {
  damaged_or_missing: "damaged_at_door",
  wrong_content: "wrong_content",
};

/** أمسكها أحد بيده أمام الماسح، أو استلمها صاحبها */
const IN_HAND: readonly ShipmentHappening["type"][] = [
  "warehouse_in",
  "back_to_warehouse",
  "load_transfer",
  "arrive",
  "go_out",
  "give_to_carrier",
  "hand_over",
  "keep",
  "deliver",
  "force_deliver",
];
export const isInHand = (type: ShipmentHappening["type"]): boolean => IN_HAND.includes(type);

export async function followCases(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, actor, after, before, note } = happening;
  switch (type) {
    case "report_missing":
      await openShipmentCase(tx, after, {
        kind: "missing",
        actor,
        note: note ?? "",
        branchId: actor?.branchId ?? null,
      });
      return;
    case "fail_attempt": {
      const kind = AT_THE_DOOR[after.failureReason ?? ""];
      if (!kind || (await openCasesOf(tx, after.id, [kind])).length > 0) return;
      await openShipmentCase(tx, before ?? after, { kind, actor, note: note ?? "سجلها المندوب" });
      return;
    }
    case "return_to_merchant":
      await closeMissing(tx, after.id);
      await closeFound(tx, after.id, "late_return");
      return;
    default:
      if (isInHand(type)) await closeMissing(tx, after.id);
  }
}
