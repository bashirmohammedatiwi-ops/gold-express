/**
 * ما يُكتب على ملصق الشحنة. يُقرأ بنطاق من يطبعه: موظف عندنا أو موظف التاجر. ولا هاتف عليه
 * ولو مخفياً: بجانبه رابط صفحة الزبون، وهي تتأكد منه بآخر أربعة أرقام
 */
import { FINAL_STATUSES, GOVERNORATES } from "@dahab/shared";
import { asc, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { branchCodeOf } from "../../lib/scope.ts";

export interface Label {
  number: string;
  merchantName: string;
  reference: string | null;
  recipientName: string | null;
  governorate: string;
  areaName: string | null;
  destinationCode: string | null;
  address: string;
  codAmount: number;
  pieces: number;
  allowOpen: boolean;
  /** البضاعة، ليعرف من يغلّف ومن يوصّل ما في الطرد */
  goods: string | null;
  notes: string | null;
  trackingToken: string;
}

export async function readLabels(tx: Tx, where: SQL | undefined, most: number): Promise<Label[]> {
  const rows = await tx
    .select({
      row: shipments,
      areaName: areas.name,
      destinationCode: branchCodeOf(shipments.destinationBranchId),
    })
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(where)
    .orderBy(asc(shipments.id))
    .limit(most);
  // الملصق عليه المبلغ، ولا حاجة له بعد التسليم
  if (rows.some(({ row }) => FINAL_STATUSES.includes(row.status))) {
    throw new AppError(409, "already_final", "انتهت بعض هذه الشحنات، ولا تحتاج ملصقاً");
  }
  return rows.map(({ row, areaName, destinationCode }) => ({
    number: row.number,
    merchantName: row.merchantName,
    reference: row.reference,
    recipientName: row.recipientName,
    governorate: GOVERNORATES[row.governorate],
    areaName,
    destinationCode,
    address: row.address,
    codAmount: row.codAmount,
    pieces: row.pieces,
    allowOpen: row.allowOpen,
    goods: row.description,
    notes: row.notes,
    trackingToken: row.trackingToken,
  }));
}
