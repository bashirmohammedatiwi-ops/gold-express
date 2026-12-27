/** الأقسام الاختيارية: تعمل في الشركة كلها، أو في فروع مختارة */
import { z } from "zod";
import { id } from "./fields.ts";

export const moduleParam = z.object({ name: z.string().max(40) });

const moduleSwitchSchema = z.object({
  /** null للشركة كلها. مفتاح الفرع يغلب مفتاح الشركة */
  branchId: id.nullable(),
  enabled: z.boolean(),
});
/** التشغيل بعد أن يؤكد ما يسبقه، ويبقى تأكيده في السجل باسمه */
export const moduleSwitchBody = moduleSwitchSchema.extend({ isReady: z.boolean().default(false) });

export const optionalModuleSchema = z.object({
  name: z.string(),
  label: z.string(),
  /** ماذا يضيف، وما يجب أن يتم قبل تشغيله */
  about: z.string(),
  before: z.string(),
  /** هل يعمل القسم عند المستخدم الحالي؟ */
  isOn: z.boolean(),
  /** مفاتيحه ضمن نطاق المستخدم الحالي */
  switches: z.array(moduleSwitchSchema),
});
export type OptionalModule = z.infer<typeof optionalModuleSchema>;
