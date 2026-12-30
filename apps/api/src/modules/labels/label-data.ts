/**
 * ما يُكتب على ملصق الشحنة. يُقرأ بنطاق من يطبعه: موظف عندنا أو موظف التاجر. والهاتف الأول لا
 * يُكتب ولو مخفياً: بجانبه رابط صفحة الزبون، وهي تتأكد منه بآخر أربعة أرقام. والثاني يُكتب إذا
 * اختار الفرع ذلك، فلا تقبله الصفحة بعدها
 */
import {
  FINAL_STATUSES,
  GOVERNORATES,
  isoDayOf,
  type ParcelPlace,
  parcelHandling,
  parcelOf,
} from "@dahab/shared";
import { asc, eq, type SQL } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { branchCodeOf } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";

export interface Label {
  number: string;
  merchantName: string;
  storeName: string | null;
  createdDay: string | null;
  reference: string | null;
  recipientName: string | null;
  secondPhone: string | null;
  governorate: string;
  areaName: string | null;
  destinationCode: string | null;
  address: string;
  codAmount: number;
  pieces: number;
  handling?: string | null;
  /** ترتيبه في طلب من عدة طرود */
  parcel: Pick<ParcelPlace, "no" | "of"> | null;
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
  const printsPhone = await branchesPrintingPhone(tx, rows);
  return rows.map(({ row, areaName, destinationCode }) => ({
    number: row.number,
    merchantName: row.merchantName,
    storeName: row.storeName,
    createdDay: isoDayOf(row.createdAt),
    reference: row.reference,
    recipientName: row.recipientName,
    secondPhone: printsPhone.has(row.originBranchId) ? row.recipientPhone2 : null,
    governorate: GOVERNORATES[row.governorate],
    areaName,
    destinationCode,
    address: row.address,
    codAmount: row.codAmount,
    pieces: row.pieces,
    handling: parcelHandling(row),
    parcel: parcelOf(row),
    allowOpen: row.allowOpen,
    goods: row.description,
    notes: row.notes,
    trackingToken: row.trackingToken,
  }));
}

/** الهاتف الثاني يُطبع في هذا الفرع. أرقام الفرع لا يراها التاجر، فتُقرأ بصلاحية النظام */
export const printsSecondPhone = async (tx: Tx, branchId: number): Promise<boolean> =>
  (await workplaceOf(tx, branchId)).rules.labelSecondPhone === 1;

const branchesPrintingPhone = (
  tx: Tx,
  rows: readonly {
    row: Pick<typeof shipments.$inferSelect, "originBranchId" | "recipientPhone2">;
  }[],
): Promise<Set<number>> =>
  elevated(tx, async () => {
    const withPhone = rows.filter(({ row }) => row.recipientPhone2 !== null);
    const printing = new Set<number>();
    for (const id of new Set(withPhone.map(({ row }) => row.originBranchId))) {
      if (await printsSecondPhone(tx, id)) printing.add(id);
    }
    return printing;
  });
