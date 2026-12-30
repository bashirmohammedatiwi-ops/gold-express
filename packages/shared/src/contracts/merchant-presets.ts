/** إعدادات الطلب المتكرر. لا يقبل النموذج حقول هوية الزبون أو عنوانه. */
import { z } from "zod";
import { amountProblem } from "../merchant-shipment.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

export const PARCEL_SIZES = ["small", "medium", "large"] as const;
export type ParcelSize = (typeof PARCEL_SIZES)[number];

export const PARCEL_SIZE_LABELS: Record<ParcelSize, string> = {
  small: "صغير",
  medium: "وسط",
  large: "كبير",
};
export function parcelHandling({
  fragile,
  parcelSize,
}: {
  fragile: boolean;
  parcelSize: ParcelSize | null;
}): string | null {
  return (
    [fragile && "قابل للكسر", parcelSize && PARCEL_SIZE_LABELS[parcelSize]]
      .filter(Boolean)
      .join(" · ") || null
  );
}

export const ownPresetsQuery = z.object({ storeId: idText.optional() });
export const ownSalesChannelBody = z.strictObject({ storeId: id.nullable(), name: text(80, 2) });
export const ownSalesChannelSchema = ownSalesChannelBody.extend({ id });
export type OwnSalesChannel = z.infer<typeof ownSalesChannelSchema>;

const templateFields = ownSalesChannelBody.extend({
  description: optionalText(300),
  pieces: z.number().int().min(1).max(999),
  codAmount: amount.superRefine((value, ctx) => {
    const error = amountProblem(value);
    if (error) ctx.addIssue({ code: "custom", message: error });
  }),
  fragile: z.boolean(),
  parcelSize: z.enum(PARCEL_SIZES).nullable(),
  channelId: id.nullable(),
});
export const ownOrderTemplateBody = templateFields
  .extend({
    addsFee: z.boolean().default(false),
  })
  .refine((template) => !template.addsFee || template.codAmount > 0, {
    path: ["codAmount"],
    message: "اكتب ثمن البضاعة قبل إضافة أجرة التوصيل",
  });
export const ownOrderTemplateSchema = templateFields.extend({
  id,
  description: z.string().nullable(),
  addsFee: z.boolean(),
});
export type OwnOrderTemplate = z.infer<typeof ownOrderTemplateSchema>;

export const ownOrderPresetsSchema = z.object({
  templates: z.array(ownOrderTemplateSchema),
  channels: z.array(ownSalesChannelSchema),
});
export type OwnOrderPresets = z.infer<typeof ownOrderPresetsSchema>;
