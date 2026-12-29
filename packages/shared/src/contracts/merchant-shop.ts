/** ما يجهّزه التاجر مرة ويعمل به كل يوم: بضاعته المحفوظة، ومتاجره */
import { z } from "zod";
import { amount, id, optionalText, text } from "./fields.ts";

// ─── البضاعة ───

export const ownGoodBody = z
  .object({
    name: text(80, 2),
    /** ثمن القطعة. يجمع التطبيق منه المبلغ، ويبقى للتاجر أن يغيّره */
    price: amount.nullable(),
  })
  .strict();
/** المخفية تبقى في طلباتها القديمة ولا تُختار لجديد */
export const ownGoodEditBody = ownGoodBody.extend({ isActive: z.boolean() });
export const ownGoodSchema = z.object({
  id,
  name: z.string(),
  price: z.number().int().nullable(),
  isActive: z.boolean(),
});
export type OwnGood = z.infer<typeof ownGoodSchema>;

// ─── المتاجر ───

export const ownStoreBody = z
  .object({
    name: text(160, 2),
    /** يأتي إليه المندوب */
    address: optionalText(300),
  })
  .strict();
export const ownStoreEditBody = ownStoreBody.extend({ isActive: z.boolean() });
export const ownStoreSchema = z.object({
  id,
  name: z.string(),
  address: z.string().nullable(),
  isActive: z.boolean(),
  /** الفرع الذي يستلم منه */
  branchName: z.string(),
});
export type OwnStore = z.infer<typeof ownStoreSchema>;
export const ownStoreAddedSchema = z.object({
  stores: z.array(ownStoreSchema),
  /** مفاتيح ربط كانت ترسل بلا متجر، ومن الآن يجب أن تكتبه في كل شحنة */
  keysToFix: z.array(z.string()),
});
export type OwnStoreAdded = z.infer<typeof ownStoreAddedSchema>;
