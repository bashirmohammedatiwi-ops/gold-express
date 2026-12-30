/** المناطق */
import { z } from "zod";
import { governorate, id, text } from "./fields.ts";

export const areaCreateBody = z.object({
  governorate,
  name: text(120, 2),
  /** مركز المحافظة أو أطرافها، والسعر يختلف بينهما */
  isCenter: z.boolean(),
  branchId: id,
});
export const areaUpdateBody = areaCreateBody.extend({ isActive: z.boolean() }).partial();
/** موقع كثير من المناطق مرة واحدة */
export const MOST_AREAS = 500;
export const areaZonesBody = z.object({
  ids: z.array(id).min(1).max(MOST_AREAS),
  isCenter: z.boolean(),
});
export const areaZonesSchema = z.object({ changed: z.number().int() });
/** مركز المحافظة أو أطرافها، كفلتر */
export const ZONE_CODES = ["center", "outskirts"] as const;
export type Zone = (typeof ZONE_CODES)[number];
export const zoneOf = (isCenter: boolean): Zone => (isCenter ? "center" : "outskirts");
export const areaSchema = z.object({
  id,
  governorate,
  name: z.string(),
  isCenter: z.boolean(),
  branchId: id,
  branchName: z.string(),
  isActive: z.boolean(),
});
export type Area = z.infer<typeof areaSchema>;
