/** طلب في عدة طرود، من نظام التاجر. كل طرد شحنة برقمها، ويُقرأ ويُلغى كغيره من الشحنات */
import { z } from "zod";
import { MOST_PARCELS } from "../order-parcels.ts";
import {
  apiAmountsProblem,
  apiParcelFields,
  apiProblem,
  apiSharedFields,
  apiShipmentSchema,
} from "./public-api.ts";

export const apiOrderBody = z
  .object({ ...apiSharedFields, parcels: z.array(z.object(apiParcelFields)) })
  .superRefine(({ parcels }, ctx) => {
    if (parcels.length < 2 || parcels.length > MOST_PARCELS) {
      ctx.addIssue(apiProblem("parcel_count", ["parcels"]));
    }
    for (const [i, parcel] of parcels.entries()) {
      const wrong = apiAmountsProblem(parcel);
      if (wrong) ctx.addIssue(apiProblem(wrong.code, ["parcels", String(i), wrong.field]));
    }
  });
export type ApiOrderInput = z.output<typeof apiOrderBody>;

export const apiOrderSchema = z.object({
  /** رقم أول طرد. ويُقرأ الطلب برقم أي طرد منه */
  number: z.string(),
  reference: z.string().nullable(),
  /** أجرة الطلب كله، مرة واحدة. null كما في الشحنة */
  fee: z.number().int().nullable(),
  /** ما يدفعه الزبون لو استلم كل ما لم يُلغَ */
  cod_amount: z.number().int(),
  parcels: z.array(apiShipmentSchema),
  warnings: apiShipmentSchema.shape.warnings,
});
export type ApiOrder = z.infer<typeof apiOrderSchema>;
