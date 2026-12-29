/** متجر الشحنة ومنطقتها مما كتبه نظام التاجر */
import type { Governorate } from "@dahab/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { stores } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { KnownArea } from "../areas/open-areas.ts";
import { type FoundArea, findArea, isUnserved, learnedAreas } from "../areas/written-area.ts";
import { ApiProblem } from "./api-problem.ts";

export const openStores = (tx: Tx, member: Member) =>
  tx
    .select({ id: stores.id, name: stores.name, address: stores.address })
    .from(stores)
    .where(
      and(
        eq(stores.merchantId, member.merchantId),
        eq(stores.isActive, true),
        member.allStores ? undefined : inArray(stores.id, [...member.storeIds]),
      ),
    )
    .orderBy(asc(stores.id));

/** متجر واحد لا يُسأل عنه. وتاجر بلا متاجر شحناته بلا متجر */
export async function storeFor(
  tx: Tx,
  member: Member,
  asked: number | null,
): Promise<number | null> {
  return storeAmong(await openStores(tx, member), asked);
}

/** المتجر الذي أرسله، أو الوحيد إذا لم يرسله */
export function storeAmong(open: readonly { id: number }[], asked: number | null): number | null {
  if (asked !== null) {
    if (!open.some(({ id }) => id === asked))
      throw new ApiProblem(422, "unknown_store", "store_id");
    return asked;
  }
  const [only, another] = open;
  if (another) throw new ApiProblem(422, "store_required", "store_id");
  return only?.id ?? null;
}

/** متجر يُصفّى به. يكفي أن يكون للمفتاح ولو توقف، لأن شحناته السابقة باقية */
export async function assertOwnStore(tx: Tx, member: Member, storeId: number): Promise<void> {
  const isCovered = member.allStores || member.storeIds.includes(storeId);
  const his = and(eq(stores.id, storeId), eq(stores.merchantId, member.merchantId));
  if (isCovered && (await tx.$count(stores, his)) > 0) return;
  throw new ApiProblem(422, "unknown_store", "store_id");
}

export interface WrittenPlace {
  province: Governorate;
  area: string | null;
  area_id: number | null;
  address: string;
}

/** برقمها إذا أُرسل، وإلا مما كُتب. ما لا نوصل إليه الآن يُرفض، إلا منطقة شحنته الحالية */
export async function areaFor(
  tx: Tx,
  member: Member,
  place: WrittenPlace,
  areas: readonly KnownArea[],
  now: number | null = null,
): Promise<FoundArea> {
  const found = await areaOf(tx, member, place, areas);
  if (found.areaId !== now && isUnserved(areas, found.areaId)) {
    throw new ApiProblem(422, "area_not_served", place.area_id === null ? "area" : "area_id");
  }
  return found;
}

async function areaOf(
  tx: Tx,
  { merchantId }: Member,
  { area_id, ...written }: WrittenPlace,
  areas: readonly KnownArea[],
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
  areas: readonly KnownArea[],
): Promise<FoundArea | null> {
  const isMoved = [province, area, area_id].some((part) => part !== undefined);
  if (!isMoved && (address === undefined || now.areaId !== null)) return null;
  const place = {
    ...{ province: province ?? now.governorate, area: area ?? null, area_id: area_id ?? null },
    address: address ?? now.address,
  };
  return areaFor(tx, member, place, areas, now.areaId);
}
