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
