/** طرود الطلب الواحد كما تظهر مع كل شحنة */
import { z } from "zod";
import { STATUSES } from "../shipment.ts";

/** مكانها في طلبها. order رقم أول طرد فيه */
export const parcelPlaceSchema = z.object({
  order: z.string(),
  no: z.number().int(),
  of: z.number().int(),
});

/** طرد آخر من الطلب نفسه. title حاله بكلام من يقرؤها */
export const siblingSchema = z.object({
  number: z.string(),
  no: z.number().int(),
  status: z.enum(STATUSES),
  title: z.string(),
});
/** لصاحبها: ومبلغه وأجرته، فيُقال له كم من الطلب كله. fee كما في الشحنة، null لمن لا يرى الأجرة */
export const ownSiblingSchema = siblingSchema.extend({
  codAmount: z.number().int(),
  fee: z.number().int().nullable(),
});
export type Sibling = z.infer<typeof siblingSchema>;
