/** بطاقة الزبون: بحث بالهاتف يعيد المنطقة فقط، ثم موافقة تعيد العنوان */
import { z } from "zod";
import { SCORE_LEVEL_CODES } from "../customer-score.ts";
import { governorate, id, phoneSchema, writtenText } from "./fields.ts";

/** الموافقة تعيد الرقم والتاجر معها، حتى يتأكد السيرفر أنها للبحث نفسه */
export const customerLookupBody = z.object({ merchantId: id, phone: phoneSchema });
/** من تطبيق التاجر، والتاجر معروف من حسابه */
export const ownCustomerLookupBody = customerLookupBody.pick({ phone: true });
/** رقم شحنة: زبونها وحده إن كان في سجل التاجر. ولا هاتف في الرابط */
export const ownCustomersQuery = z.object({ number: writtenText().max(40).optional() });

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
  /** null إذا لم يُنفذ البحث. الأعداد من كل التجار، بلا اسم أي منهم */
  score: z
    .object({
      received: z.number().int(),
      refused: z.number().int(),
      unreached: z.number().int(),
      grade: z.number().int().nullable(),
      level: z.enum(SCORE_LEVEL_CODES),
    })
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

/** زبون من سجل التاجر، يبقى في ذاكرة تطبيقه ليكتب شحنته إذا انقطع الإنترنت */
export const recentCustomerSchema = customerAddressSchema.extend({ phone: z.string() });
export type RecentCustomer = z.infer<typeof recentCustomerSchema>;
/** أحدثهم فقط، فلا يحمل الهاتف سجل التاجر كله */
export const RECENT_CUSTOMERS = 100;
/** بعدها بلا اتصال تُمسح النسخة من الهاتف */
export const RECENT_CUSTOMERS_DAYS = 7;
