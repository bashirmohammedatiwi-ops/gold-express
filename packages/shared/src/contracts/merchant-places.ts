/** الأماكن التي نستلم منها: كل متجر يعمل، والتاجر نفسه إذا لا متاجر له */
import { z } from "zod";
import { id, idText, searchText } from "./fields.ts";

/** مكان لم نستلم منه شحنة منذ هذه الأيام، أو منذ فُتح */
export const SILENT_PLACE_DAYS = 30;
export const PLACE_LACKS = {
  courier: "بلا مندوب استلام",
  shipments: "لا تنشئ شحنات",
} as const;
export type PlaceLack = keyof typeof PLACE_LACKS;
export const PLACE_LACK_CODES = Object.keys(PLACE_LACKS) as [PlaceLack, ...PlaceLack[]];

export const merchantPlacesQuery = z.object({
  q: searchText,
  branchId: idText.optional(),
  lacks: z.enum(PLACE_LACK_CODES).optional(),
  cursor: z
    .string()
    .regex(/^\d{1,9}-\d{1,9}$/)
    .optional(),
});
export const merchantPlaceSchema = z.object({
  merchantId: id,
  merchantName: z.string(),
  phone: z.string(),
  /** null: التاجر نفسه، فلا متاجر له */
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  branchId: id,
  branchName: z.string(),
  courierId: z.uuid().nullable(),
  courierName: z.string().nullable(),
  /** null: لم يرسل أبداً */
  lastShipmentAt: z.string().nullable(),
});
export type MerchantPlaceRow = z.infer<typeof merchantPlaceSchema>;
export const merchantPlacesSchema = z.object({
  items: z.array(merchantPlaceSchema),
  nextCursor: z.string().nullable(),
});
export type MerchantPlaces = z.infer<typeof merchantPlacesSchema>;

/** من يستلم من المكان عادة. طلب الاستلام الجديد يُسند إليه وحده. null بلا مندوب */
export const usualCourierBody = z.object({
  storeId: id.nullable(),
  courierId: z.uuid().nullable(),
});
