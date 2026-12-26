/** الأقاليم والفروع والمحطات */
import { z } from "zod";
import { STATION_KINDS } from "../access.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { contactPhone, emergencyNumber, id, optionalText, text } from "./fields.ts";

export const regionCreateBody = z.object({ name: text(80, 2) });
export const regionUpdateBody = regionCreateBody.extend({ isActive: z.boolean() }).partial();
export const regionSchema = z.object({
  id,
  name: z.string(),
  isActive: z.boolean(),
  branchCount: z.number().int(),
});
export type Region = z.infer<typeof regionSchema>;

export const branchCreateBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "من 2 إلى 6 أحرف إنكليزية أو أرقام، مثال: NJF"),
  name: text(120, 2),
  governorate: z.enum(GOVERNORATE_CODES, "اختر المحافظة"),
  regionId: id.nullable(),
  phone: contactPhone,
  /** ما جرّبه مدير الفرع واتصل به. null قبل ذلك */
  emergencyPhone: emergencyNumber.optional(),
  address: optionalText(300),
  /** ما زال على النظام القديم: يستلم هنا ما يأتيه من فرع انتقل، ويسلّمه */
  isHandoverOnly: z.boolean().default(false),
});
/** ينتهي «يستلم ويسلّم فقط» يوم يُوافق على نقله، لا بضغطة */
export const branchUpdateBody = branchCreateBody
  .omit({ isHandoverOnly: true })
  .extend({ isActive: z.boolean() })
  .partial();

export const branchSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  governorate: z.enum(GOVERNORATE_CODES),
  regionId: id.nullable(),
  regionName: z.string().nullable(),
  phone: z.string().nullable(),
  emergencyPhone: z.string().nullable(),
  address: z.string().nullable(),
  isActive: z.boolean(),
  isHandoverOnly: z.boolean(),
  managerName: z.string().nullable(),
  staffCount: z.number().int(),
});
export type Branch = z.infer<typeof branchSchema>;

export const branchStateLabel = (branch: Pick<Branch, "isActive" | "isHandoverOnly">): string => {
  if (!branch.isActive) return "متوقف";
  return branch.isHandoverOnly ? "يستلم ويسلّم فقط" : "يعمل";
};

/** أسماء كل الفروع العاملة، لاختيار الوجهة. لا تكشف غير الاسم لمن هو خارج نطاقها */
export const branchNameSchema = z.object({ id, name: z.string() });
export type BranchName = z.infer<typeof branchNameSchema>;

export const stationCreateBody = z.object({
  branchId: id,
  name: text(120, 2),
  kind: z.enum(STATION_KINDS, "اختر النوع"),
  address: optionalText(300),
});
/** المحطة لا تنتقل بين الفروع، لأن موظفيها وشحناتها مرتبطون بفرعها */
export const stationUpdateBody = stationCreateBody
  .omit({ branchId: true })
  .extend({ isActive: z.boolean() })
  .partial();
export const stationSchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  name: z.string(),
  kind: z.enum(STATION_KINDS),
  address: z.string().nullable(),
  isActive: z.boolean(),
  staffCount: z.number().int(),
  /** الشحنات الموجودة فيها الآن */
  shipmentCount: z.number().int(),
});
export type Station = z.infer<typeof stationSchema>;
