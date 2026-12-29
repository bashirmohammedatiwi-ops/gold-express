/** كشوف التوزيع: كل قائمة خرج بها مندوب، برقمها الثابت، وكيف انتهت كل شحنة فيها */
import { z } from "zod";
import { MANIFEST_ENDINGS } from "../manifests.ts";
import { dayText, id, idText, text } from "./fields.ts";

export const manifestListQuery = z.object({
  branchId: idText.optional(),
  courierId: z.uuid().optional(),
  /** رقم الكشف، أو رقم أي شحنة فيه */
  q: text(60).optional(),
  day: dayText.optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export type ManifestFilters = Omit<z.output<typeof manifestListQuery>, "cursor">;

const counts = {
  count: z.number().int(),
  delivered: z.number().int(),
  returned: z.number().int(),
  /** نُقلت إلى مندوب آخر، أو فُقدت */
  gone: z.number().int(),
  /** ما زالت معه */
  left: z.number().int(),
};
export const manifestSchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  courierId: z.uuid(),
  courierName: z.string(),
  day: z.string(),
  openedAt: z.string(),
  /** null قبل أن يوافق عليه ويخرج، فقد يزيد */
  leftAt: z.string().nullable(),
  ...counts,
});
export type Manifest = z.infer<typeof manifestSchema>;
export const manifestListSchema = z.object({
  items: z.array(manifestSchema),
  nextCursor: z.number().int().nullable(),
});

export const manifestItemSchema = z.object({
  number: z.string(),
  merchantName: z.string(),
  recipientName: z.string().nullable(),
  phone: z.string(),
  areaName: z.string().nullable(),
  address: z.string(),
  pieces: z.number().int(),
  /** null مخفي عمّن يعدّ نقد المندوب حتى يُعدّ */
  codAmount: z.number().int().nullable(),
  ending: z.enum(MANIFEST_ENDINGS).nullable(),
  endedAt: z.string().nullable(),
});
export type ManifestItem = z.infer<typeof manifestItemSchema>;
export const manifestFileSchema = manifestSchema.extend({ items: z.array(manifestItemSchema) });
export type ManifestFile = z.infer<typeof manifestFileSchema>;

/** المندوب يرى كشوفه وحده */
export const ownManifestsQuery = manifestListQuery.pick({ q: true, cursor: true });
export const ownManifestFileSchema = manifestSchema.extend({
  items: z.array(
    manifestItemSchema
      .pick({ number: true, recipientName: true, areaName: true, ending: true, endedAt: true })
      .extend({ codAmount: z.number().int() }),
  ),
});
export type OwnManifestFile = z.infer<typeof ownManifestFileSchema>;
