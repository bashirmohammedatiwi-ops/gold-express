/** الأقسام الاختيارية: تعمل في الشركة كلها، أو في فروع مختارة */
import { z } from "zod";
import { id } from "./fields.ts";

export const moduleParam = z.object({ name: z.string().max(40) });

export const moduleSwitchBody = z.object({
  /** null للشركة كلها. مفتاح الفرع يغلب مفتاح الشركة */
  branchId: id.nullable(),
  enabled: z.boolean(),
});

export const optionalModuleSchema = z.object({
  name: z.string(),
  label: z.string(),
  /** ماذا يضيف، وما يجب أن يتم قبل تشغيله */
  about: z.string(),
  before: z.string(),
  /** هل يعمل القسم عند المستخدم الحالي؟ */
  isOn: z.boolean(),
  /** مفاتيحه ضمن نطاق المستخدم الحالي */
  switches: z.array(moduleSwitchBody),
});
export type OptionalModule = z.infer<typeof optionalModuleSchema>;
