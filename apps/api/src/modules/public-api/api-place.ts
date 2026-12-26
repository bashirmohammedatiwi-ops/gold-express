/** متجر الشحنة ومنطقتها مما كتبه نظام التاجر */
import type { Governorate } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { stores } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { OpenArea } from "../areas/open-areas.ts";
import { type FoundArea, findArea, learnedAreas } from "../areas/written-area.ts";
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

/** برقمها إذا أُرسل، وإلا مما كُتب */
export async function areaFor(
  tx: Tx,
  { merchantId }: Member,
  { area_id, ...written }: WrittenPlace,
  areas: readonly OpenArea[],
): Promise<FoundArea> {
  if (area_id === null) {
    const learned = written.area === null ? () => undefined : await learnedAreas(tx, merchantId);
    return findArea(written, areas, learned);
  }
  const isHere = areas.some(
    ({ id, governorate }) => id === area_id && governorate === written.province,
  );
  if (!isHere) throw new ApiProblem(422, "unknown_area", "area_id");
  return { areaId: area_id, areaText: null };
}

interface PlaceNow {
  governorate: Governorate;
  areaId: number | null;
  address: string;
}
/** منطقتها بعد التعديل، أو null إذا لم يمسها. والعنوان الجديد يُقرأ إذا لم نعرفها من قبل */
export async function areaAfter(
  tx: Tx,
  member: Member,
  now: PlaceNow,
  { province, area, area_id, address }: Partial<WrittenPlace>,
  areas: readonly OpenArea[],
): Promise<FoundArea | null> {
  const isMoved = [province, area, area_id].some((part) => part !== undefined);
  if (!isMoved && (address === undefined || now.areaId !== null)) return null;
  const place = {
    ...{ province: province ?? now.governorate, area: area ?? null, area_id: area_id ?? null },
    address: address ?? now.address,
  };
  return areaFor(tx, member, place, areas);
}
