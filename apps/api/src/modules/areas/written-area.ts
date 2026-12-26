/** منطقة كتبها التاجر نصاً: في نظامه أو في ملفه */
import { areaWritten, GOVERNORATES, type Governorate, placeKey } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantAreaNames } from "../../db/schema/index.ts";
import type { ShipmentListener } from "../../lib/events.ts";
import type { KnownArea, OpenArea } from "./open-areas.ts";

interface WrittenArea {
  province: Governorate;
  area: string | null;
  address: string;
}
export interface FoundArea {
  areaId: number | null;
  /** ما كتبه ولم نعرفه، لمن يحدد المنطقة */
  areaText: string | null;
}

/** ما اختاره موظفنا من قبل لأسماء كتبها هذا التاجر */
export type LearnedAreas = (province: Governorate, written: string) => number | undefined;
export async function learnedAreas(tx: Tx, merchantId: number): Promise<LearnedAreas> {
  const names = await tx
    .select()
    .from(merchantAreaNames)
    .where(eq(merchantAreaNames.merchantId, merchantId));
  const keyOf = (province: string, written: string) => `${province} ${written}`;
  const known = new Map(names.map((n) => [keyOf(n.governorate, n.written), n.areaId]));
  return (province, written) => known.get(keyOf(province, placeKey(written)));
}

/**
 * المنطقة باسمها، ثم بما اختاره موظفنا لهذا الاسم من قبل، ثم من أول العنوان.
 * ما لم يُعرف لا يوقف الطلب: تُقبل الشحنة وتنتظر من يحدد منطقتها.
 */
export function findArea(
  { province, area, address }: WrittenArea,
  areas: readonly OpenArea[],
  learned: LearnedAreas,
): FoundArea {
  // كثير من المتاجر يكتب المحافظة في حقل المدينة أيضاً
  const isSaid = area !== null && placeKey(area) !== placeKey(GOVERNORATES[province]);
  if (!isSaid) return { areaId: areaWritten(address, province, areas), areaText: null };
  const named = areaWritten(area, province, areas);
  if (named !== null) return { areaId: named, areaText: null };
  const before = learned(province, area);
  const isOpen = areas.some(({ id }) => id === before);
  return { areaId: isOpen && before !== undefined ? before : null, areaText: area };
}

/** عُرفت المنطقة، ولا يستقبل فرعها شحنات جديدة الآن */
export const isUnserved = (areas: readonly KnownArea[], areaId: number | null): boolean =>
  areas.some(({ id, isServed }) => id === areaId && !isServed);

/** حدد موظفنا منطقة شحنة كُتبت نصاً، أو صححها. يُحفظ اختياره لهذا التاجر */
export const learnAreaName: ShipmentListener = async (tx, { before, after }) => {
  const { areaId, areaText, governorate, merchantId } = after;
  if (areaText === null || areaId === null || areaId === before?.areaId) return;
  const key = { merchantId, governorate, written: placeKey(areaText) };
  await elevated(tx, () =>
    tx
      .insert(merchantAreaNames)
      .values({ ...key, areaId })
      .onConflictDoUpdate({
        target: [
          merchantAreaNames.merchantId,
          merchantAreaNames.governorate,
          merchantAreaNames.written,
        ],
        set: { areaId },
      }),
  );
};
