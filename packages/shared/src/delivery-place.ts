/** أين سُلّمت الشحنة، وهل هذا عند عنوان زبونها */
import { z } from "zod";

export const geoPointSchema = z.object({ lat: z.number(), lng: z.number() });
export type GeoPoint = z.infer<typeof geoPointSchema>;

const EARTH_METERS = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** المسافة بين نقطتين بالأمتار، على سطح الأرض */
export function metersBetween(from: GeoPoint, to: GeoPoint): number {
  const north = Math.sin(radians(to.lat - from.lat) / 2) ** 2;
  const east = Math.sin(radians(to.lng - from.lng) / 2) ** 2;
  const arc = north + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * east;
  return Math.round(2 * EARTH_METERS * Math.asin(Math.min(1, Math.sqrt(arc))));
}

/** المسافة null لزبون لا نعرف مكانه بعد */
export interface PlaceProof {
  place: GeoPoint | null;
  meters: number | null;
  /** كُتب رمز صحيح، فمن استلمها هو صاحبها أو من ينوب عنه */
  hasCode: boolean;
}

/**
 * هل يكفي المكان ليُدفع مالها قبل وصول نقدها. أول تسليم لزبون يثبته رمزه،
 * والصورة وحدها لا تقول أين التُقطت.
 */
export function isPlaceProven({ place, meters, hasCode }: PlaceProof, nearMeters: number): boolean {
  if (place === null) return false;
  return meters === null ? hasCode : meters <= nearMeters;
}
