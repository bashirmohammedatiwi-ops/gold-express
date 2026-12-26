/** بطاقة الزبون: بحث بالهاتف يعيد المنطقة فقط، ثم موافقة تعيد العنوان */
import { z } from "zod";
import { governorate, id, phoneSchema } from "./fields.ts";

/** الموافقة تعيد الرقم والتاجر معها، حتى يتأكد السيرفر أنها للبحث نفسه */
export const customerLookupBody = z.object({ merchantId: id, phone: phoneSchema });
/** من تطبيق التاجر، والتاجر معروف من حسابه */
export const ownCustomerLookupBody = customerLookupBody.pick({ phone: true });

export const LOOKUP_OUTCOMES = [
  /** من زبائن هذا التاجر */
  "own",
  /** مسجل عند تاجر آخر */
  "shared",
  "none",
  /** عناوين كثيرة لزبائن غيره لم تصلنا شحناتها، فتوقف اقتراحها */
  "paused",
  /** وصل حد البحث */
  "limited",
] as const;

export const customerLookupSchema = z.object({
  /** null إذا لم يُنفذ البحث */
  id: z.uuid().nullable(),
  outcome: z.enum(LOOKUP_OUTCOMES),
  suggestion: z
    .object({ governorate, areaName: z.string().nullable(), wasDelivered: z.boolean() })
    .nullable(),
});
export type CustomerLookup = z.infer<typeof customerLookupSchema>;

export const customerAddressSchema = z.object({
  /** الاسم والهاتف الثاني لزبائن التاجر نفسه فقط */
  name: z.string().nullable(),
  phone2: z.string().nullable(),
  governorate,
  /** null إذا أُغلقت المنطقة، فيختارها المستخدم */
  areaId: id.nullable(),
  address: z.string(),
  wasDelivered: z.boolean(),
});
export type CustomerAddress = z.infer<typeof customerAddressSchema>;
