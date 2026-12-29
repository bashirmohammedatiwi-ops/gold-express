/** طرود الطلب الواحد كما تظهر مع كل شحنة */
import { z } from "zod";
import { MOST_PARCELS } from "../order-parcels.ts";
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
export type Sibling = z.infer<typeof siblingSchema>;

/** طردان على الأقل: طرد واحد شحنة عادية */
export const parcelsOf = <Parcel extends z.ZodType>(parcel: Parcel) =>
  z.array(parcel).min(2, "طردان على الأقل").max(MOST_PARCELS, `الطلب ${MOST_PARCELS} طرود أو أقل`);
