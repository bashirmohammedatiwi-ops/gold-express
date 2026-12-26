/** شحنات التاجر في تطبيقه. ما لا يحق للموظف معرفته يصل null، ولا يصل مخفياً في الشاشة وحدها */
import { z } from "zod";
import {
  amountProblem,
  OWN_NEED_CODES,
  OWN_TONES,
  OWN_VIEW_CODES,
  valueProblem,
} from "../merchant-shipment.ts";
import { governorate, id, optionalText, searchText, text } from "./fields.ts";
import { shipmentCreateBody } from "./shipments.ts";

const fields = shipmentCreateBody.omit({ requestId: true, merchantId: true, reference: true });
const ownFields = {
  ...fields.shape,
  /** المنطقة من القائمة دائماً. العنوان غير الواضح نسأل عنه التاجر نفسه، وهو هنا */
  areaId: id,
  recipientName: text(160, 2),
};
interface Amounts {
  codAmount: number;
  declaredValue: number | null;
}
const checkAmounts = ({ codAmount, declaredValue }: Amounts, ctx: z.RefinementCtx): void => {
  const amount = amountProblem(codAmount);
  if (amount) ctx.addIssue({ code: "custom", path: ["codAmount"], message: amount });
  const value = amount ? null : valueProblem(codAmount, declaredValue);
  if (value) ctx.addIssue({ code: "custom", path: ["declaredValue"], message: value });
};

export const ownShipmentBody = z
  .object({ requestId: z.uuid(), reference: optionalText(60), ...ownFields })
  .superRefine(checkAmounts);
/** قبل أن نستلمها. يُرسل النموذج كاملاً */
export const ownShipmentEditBody = z
  .object({ reference: optionalText(60), ...ownFields })
  .omit({ storeId: true })
  .superRefine(checkAmounts);

export const ownShipmentSummarySchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  recipientName: z.string().nullable(),
  /** كامل: هو زبون التاجر، وموظفه يتصل به */
  recipientPhone: z.string(),
  governorate,
  areaName: z.string().nullable(),
  storeName: z.string().nullable(),
  codAmount: z.number().int(),
  title: z.string(),
  tone: z.enum(OWN_TONES),
  need: z.enum(OWN_NEED_CODES).nullable(),
  postponedTo: z.string().nullable(),
  /** المندوب الذي هي معه في الطريق إلى الزبون */
  courierName: z.string().nullable(),
  createdAt: z.string(),
  statusChangedAt: z.string(),
});
export type OwnShipmentSummary = z.infer<typeof ownShipmentSummarySchema>;

export const ownShipmentStepSchema = z.object({
  at: z.string(),
  title: z.string(),
  /** فرعنا الذي كانت فيه، أو موظف التاجر الذي فعلها */
  by: z.string().nullable(),
});
export type OwnShipmentStep = z.infer<typeof ownShipmentStepSchema>;

export const ownShipmentSchema = ownShipmentSummarySchema.extend({
  storeId: id.nullable(),
  areaId: id.nullable(),
  address: z.string(),
  recipientPhone2: z.string().nullable(),
  declaredValue: z.number().int().nullable(),
  pieces: z.number().int(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  allowOpen: z.boolean(),
  /** null لمن لا يرى الأجرة. والصافي معها، لأن الفرق بين المبلغين يكشفها */
  fee: z.number().int().nullable(),
  net: z.number().int().nullable(),
  steps: z.array(ownShipmentStepSchema),
  /** رسالة جاهزة لزبونه بحال شحنته */
  customerText: z.string().nullable(),
  /** يعدّلها ويلغيها هو الآن، بلا سؤال أحد */
  mayEdit: z.boolean(),
});
export type OwnShipment = z.infer<typeof ownShipmentSchema>;

export const ownShipmentListQuery = z.object({
  view: z.enum(OWN_VIEW_CODES).default("running"),
  /** اسم الزبون أو هاتفه أو رقم الشحنة. معه لا يُنظر إلى view */
  q: searchText,
  cursor: z.coerce.number().int().positive().optional(),
});
export const ownShipmentListSchema = z.object({
  items: z.array(ownShipmentSummarySchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnShipmentList = z.infer<typeof ownShipmentListSchema>;

export const ownShipmentCountsSchema = z.object({
  needs: z.number().int(),
  running: z.number().int(),
  returning: z.number().int(),
  deliveredToday: z.number().int(),
});
export type OwnShipmentCounts = z.infer<typeof ownShipmentCountsSchema>;

export const ownQuoteBody = z.object({ storeId: id.nullable(), areaId: id });
export const ownQuoteSchema = z.object({ fee: z.number().int() });

export const ownAreaSchema = z.object({ id, name: z.string(), governorate });

export const messageBody = z.object({ text: text(2000) });
/** ما فيه شك يصل null، ويكتبه الموظف */
export const messageReadingSchema = z.object({
  name: z.string().nullable(),
  phone: z.string().nullable(),
  phone2: z.string().nullable(),
  governorate: governorate.nullable(),
  areaId: id.nullable(),
  landmark: z.string().nullable(),
  codAmount: z.number().int().nullable(),
});
