/** متاجر الحساب من نظام التاجر أو منصته: يقرؤها، ويفتح متجراً جديداً */
import { z } from "zod";
import { id, optionalText, text } from "./fields.ts";

export const apiStoreBody = z.object({
  /** لا يتكرر في الحساب، فإرساله مرتين يعيد المتجر الأول */
  name: text(160, 2),
  /** يأتي إليه المندوب */
  address: optionalText(300).default(null),
});
export type ApiStoreInput = z.output<typeof apiStoreBody>;

/** يُرسل id في store_id مع كل شحنة منه */
export const apiStoreSchema = z.object({ id, name: z.string(), address: z.string().nullable() });
export type ApiStore = z.infer<typeof apiStoreSchema>;
/** المفتوحة التي يعمل عليها هذا المفتاح */
export const apiStoresSchema = z.object({ items: z.array(apiStoreSchema) });
export const apiStoreAddedSchema = z.object({
  store: apiStoreSchema,
  /** متاجر الحساب كلها الآن. أول متجر يُضاف يفتح معه متجراً باسم الحساب لما كان بلا متجر */
  stores: z.array(apiStoreSchema),
  /** أسماء مفاتيح أخرى كانت ترسل بلا store_id، ومن الآن يلزمها */
  keys_to_fix: z.array(z.string()),
});
export type ApiStoreAdded = z.infer<typeof apiStoreAddedSchema>;
