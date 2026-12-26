/** هل يكفي ما عند المندوب ليسجل التسليم. يفحصه السيرفر مع كل تسليم، من أي تطبيق جاء */
import {
  CODE_WAYS,
  type CodeWay,
  isProven,
  type ProofNeed,
  proofNeed,
  type StopProof,
  type WorkRules,
} from "@dahab/shared";
import { and, desc, eq, gte, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { deliveryCodes, earlyPays, shipmentPhotos, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { IS_RUNNING } from "../payouts/early-dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

/** ما سبق زيارته هذه لا يثبتها. مع مندوب آخر أو في يوم آخر يبدأ الإثبات من جديد */
export const visitStart = (row: Pick<ShipmentRow, "listedAt" | "wentOutAt">): Date =>
  row.listedAt ?? row.wentOutAt ?? new Date(0);

/** أي هؤلاء التجار يُدفع له عند التسليم الآن */
async function paidEarly(tx: Tx, merchantIds: number[]): Promise<Set<number>> {
  const rows = await elevated(tx, () =>
    tx
      .select({ id: earlyPays.merchantId })
      .from(earlyPays)
      .where(and(inArray(earlyPays.merchantId, merchantIds), IS_RUNNING)),
  );
  return new Set(rows.map(({ id }) => id));
}

/** الرموز التي كُتبت صحيحة في الزيارة الحالية. الأحدث أولاً */
const IN_THIS_VISIT = and(
  eq(deliveryCodes.courierId, shipments.holderUserId),
  isNotNull(deliveryCodes.usedAt),
  gte(
    deliveryCodes.usedAt,
    sql`coalesce(${shipments.listedAt}, ${shipments.wentOutAt}, '-infinity')`,
  ),
);
async function codesUsed(tx: Tx, where: SQL): Promise<Map<number, CodeWay>> {
  const rows = await tx
    .select({ shipmentId: deliveryCodes.shipmentId, way: deliveryCodes.way })
    .from(deliveryCodes)
    .innerJoin(shipments, eq(shipments.id, deliveryCodes.shipmentId))
    .where(and(where, IN_THIS_VISIT))
    .orderBy(desc(deliveryCodes.usedAt));
  // Map يحفظ آخر قيمة للمفتاح، والمطلوب الأحدث
  return new Map(rows.toReversed().map(({ shipmentId, way }) => [shipmentId, way]));
}

/** لقائمة كاملة بثلاث قراءات، مهما طالت */
export async function proofsOf(
  tx: Tx,
  rows: readonly ShipmentRow[],
  rules: WorkRules,
): Promise<Map<number, StopProof>> {
  if (rows.length === 0) return new Map();
  const early = await paidEarly(tx, [...new Set(rows.map(({ merchantId }) => merchantId))]);
  const needs = rows.map((row) => ({
    id: row.id,
    need: proofNeed({ ...row, isPaidEarly: early.has(row.merchantId) }, rules),
  }));
  const asked = needs.filter(({ need }) => need !== "none").map(({ id }) => id);
  const codes =
    asked.length === 0
      ? new Map<number, CodeWay>()
      : await codesUsed(tx, inArray(deliveryCodes.shipmentId, asked));
  return new Map(needs.map(({ id, need }) => [id, { need, code: codes.get(id) ?? null }]));
}

export async function proofOf(tx: Tx, row: ShipmentRow): Promise<StopProof> {
  const { rules } = await workplaceOf(tx, row.currentBranchId);
  return (await proofsOf(tx, [row], rules)).get(row.id) ?? { need: "none", code: null };
}

/** ما عند المندوب لإثبات تسليمها في هذه الزيارة */
export interface DoorProof extends StopProof {
  photos: { id: string; hasArrived: boolean }[];
}

async function photosOf(tx: Tx, row: ShipmentRow): Promise<DoorProof["photos"]> {
  if (row.holderUserId === null) return [];
  return tx
    .select({
      id: shipmentPhotos.id,
      hasArrived: sql<boolean>`${shipmentPhotos.photoId} is not null`,
    })
    .from(shipmentPhotos)
    .where(
      and(
        eq(shipmentPhotos.shipmentId, row.id),
        eq(shipmentPhotos.courierId, row.holderUserId),
        gte(shipmentPhotos.createdAt, visitStart(row)),
      ),
    );
}

const MISSING: Record<Exclude<ProofNeed, "none">, string> = {
  code: "لا تُسلَّم بلا رمز الزبون. إذا كتبت رمزاً بديلاً فمعه صورة",
  code_or_photo: "تحتاج رمز الزبون أو صورة التسليم",
};

export async function assertProven(tx: Tx, row: ShipmentRow): Promise<DoorProof> {
  const door = { ...(await proofOf(tx, row)), photos: await photosOf(tx, row) };
  const { need, code, photos } = door;
  if (need !== "none" && !isProven(need, { code, hasPhoto: photos.length > 0 })) {
    throw new AppError(409, "needs_proof", MISSING[need]);
  }
  return door;
}

/** بماذا ثبت التسليم، لخطها الزمني. null لما لا يحتاج إثباتاً */
export const proofText = ({ need, code, photos }: DoorProof): string | null =>
  need === "none"
    ? null
    : [code && CODE_WAYS[code], photos.length > 0 && "صورة"].filter(Boolean).join("، ");

/** «لم يصل الرمز» لا تُحسب زيارة، فلا تُقبل لما يُسلَّم بلا رمز */
export async function assertCodeMissing(tx: Tx, row: ShipmentRow): Promise<void> {
  const { need, code } = await proofOf(tx, row);
  if (need === "code" && code === null) return;
  throw new AppError(409, "code_not_needed", "هذه الشحنة لا ينقصها رمز. سجّل ما حدث معها");
}
