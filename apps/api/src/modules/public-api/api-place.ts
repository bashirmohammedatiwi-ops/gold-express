/** متجر الشحنة ومنطقتها مما كتبه نظام التاجر */
import { areaWritten, GOVERNORATES, type Governorate, placeKey } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantAreaNames, stores } from "../../db/schema/index.ts";
import type { ShipmentListener } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import type { OpenArea } from "../areas/open-areas.ts";
import { ApiProblem } from "./api-problem.ts";

/** متجر واحد لا يُسأل عنه. وتاجر بلا متاجر شحناته بلا متجر */
export async function storeFor(
  tx: Tx,
  member: Member,
  asked: number | null,
): Promise<number | null> {
  const open = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(
      and(
        eq(stores.merchantId, member.merchantId),
        eq(stores.isActive, true),
        member.allStores ? undefined : inArray(stores.id, [...member.storeIds]),
      ),
    );
  if (asked !== null) {
    if (!open.some(({ id }) => id === asked))
      throw new ApiProblem(422, "unknown_store", "store_id");
    return asked;
  }
  const [only, another] = open;
  if (another) throw new ApiProblem(422, "store_required", "store_id");
  return only?.id ?? null;
}

export interface WrittenPlace {
  province: Governorate;
  area: string | null;
  area_id: number | null;
  address: string;
}

/**
 * المنطقة برقمها، ثم باسمها، ثم بما اختاره موظفنا لهذا الاسم من قبل، ثم من أول العنوان.
 * ما لم يُعرف لا يوقف الطلب: تُقبل الشحنة وتنتظر من يحدد منطقتها.
 */
export async function areaFor(
  tx: Tx,
  { merchantId }: Member,
  { province, area, area_id, address }: WrittenPlace,
  areas: readonly OpenArea[],
): Promise<{ areaId: number | null; areaText: string | null }> {
  if (area_id !== null) {
    const isHere = areas.some(({ id, governorate }) => id === area_id && governorate === province);
    if (!isHere) throw new ApiProblem(422, "unknown_area", "area_id");
    return { areaId: area_id, areaText: null };
  }
  // كثير من المتاجر يكتب المحافظة في حقل المدينة أيضاً
  const isSaid = area !== null && placeKey(area) !== placeKey(GOVERNORATES[province]);
  if (!isSaid) return { areaId: areaWritten(address, province, areas), areaText: null };
  const named = areaWritten(area, province, areas);
  if (named !== null) return { areaId: named, areaText: null };
  const [learned] = await tx
    .select({ id: merchantAreaNames.areaId })
    .from(merchantAreaNames)
    .where(
      and(
        eq(merchantAreaNames.merchantId, merchantId),
        eq(merchantAreaNames.governorate, province),
        eq(merchantAreaNames.written, placeKey(area)),
      ),
    );
  const isOpen = areas.some(({ id }) => id === learned?.id);
  return { areaId: isOpen && learned ? learned.id : null, areaText: area };
}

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
