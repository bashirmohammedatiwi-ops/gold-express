/** بحوث حفظها الموظف لنفسه: فلاتر الشحنات وأعمدتها كما هي في الرابط */
import { z } from "zod";
import { SHIPMENT_FILTER_KEYS } from "../shipment-conditions.ts";
import { id, text } from "./fields.ts";
import { shipmentColumnsText, shipmentFiltersQuery } from "./shipments.ts";

/** أكثر منها لا يُقرأ في سطر واحد فوق القائمة */
export const MOST_SAVED_SEARCHES = 12;

const listLink = shipmentFiltersQuery.extend({ columns: shipmentColumnsText.optional() });
/** تُحفظ كما كُتبت، فيبقى «اليوم» يوماً يتحرك. وتُفحص، فلا يُحفظ بحث لا يفتح */
export const savedFilters = z
  .partialRecord(z.enum([...SHIPMENT_FILTER_KEYS, "columns"]), z.string().min(1).max(400))
  .refine((values) => Object.keys(values).length > 0, "اختر شرطاً أو أعمدة قبل الحفظ")
  .refine((values) => listLink.safeParse(values).success, "في البحث شرط غير صحيح");

export const savedSearchBody = z.object({ name: text(40), filters: savedFilters });
export const savedSearchSchema = z.object({ id, name: z.string(), filters: savedFilters });
export type SavedSearch = z.infer<typeof savedSearchSchema>;
