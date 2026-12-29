/** الرحلات والأكياس بين الفروع */
import { z } from "zod";
import { CARRIED_BY_CODES } from "../branch-routes.ts";
import { amount, dayText, id, idText, instant, optionalText, text } from "./fields.ts";

export const TRIP_STATUSES = ["loading", "on_road", "arrived", "closed", "cancelled"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  loading: "قيد التحميل",
  on_road: "في الطريق",
  arrived: "وصلت، وتُطابق الآن",
  closed: "أُغلقت",
  cancelled: "أُلغيت",
};

export const tripCreateBody = z.object({
  fromBranchId: id,
  toBranchId: id,
  driverId: z.uuid("اختر السائق"),
  vehicle: optionalText(60),
  /** متى يُتوقع وصولها. بعده تظهر متأخرة */
  expectedAt: instant,
  /** تمر بفرع الوصول في طريقها إلى فروع أخرى، فتُحمَّل فيها شحنات غيره أيضاً */
  isRelay: z.boolean(),
});
export const tripNoteBody = z.object({ note: optionalText(400) });

/** كلفة غير ما حسبه المسار، وسببها */
export const tripCostBody = z.object({ cost: amount, note: text(400, 3) });

/** ما تكلّفه الرحلة على الشركة. amount فارغ قبل انطلاقها، أو حين لا مسار لها */
const tripCostSchema = z.object({
  amount: z.number().int().nullable(),
  /** ما حسبه المسار يوم انطلقت */
  byRoute: z.number().int().nullable(),
  center: z.number().int(),
  outskirts: z.number().int(),
  /** لمن غُيّرت كلفتها: السبب ومن كتبه */
  note: z.string().nullable(),
  byName: z.string().nullable(),
});

export const tripSchema = z.object({
  id,
  fromBranchId: id,
  fromBranchName: z.string(),
  toBranchId: id,
  toBranchName: z.string(),
  driverId: z.uuid(),
  driverName: z.string(),
  vehicle: z.string().nullable(),
  isRelay: z.boolean(),
  status: z.enum(TRIP_STATUSES),
  expectedAt: z.string(),
  leftAt: z.string().nullable(),
  arrivedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  note: z.string().nullable(),
  /** ما حُمِّل فيها، وما مُسح منه عند الوصول، وما لم يصل */
  loaded: z.number().int(),
  arrived: z.number().int(),
  missing: z.number().int(),
  isLate: z.boolean(),
  carriedBy: z.enum(CARRIED_BY_CODES),
  haulerName: z.string().nullable(),
  /** null لمن لا يرى كلفة الشركة */
  cost: tripCostSchema.nullable(),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripShipmentSchema = z.object({
  number: z.string(),
  areaName: z.string().nullable(),
  codAmount: z.number().int().nullable(),
  bagCode: z.string().nullable(),
  arrivedAt: z.string().nullable(),
  isMissing: z.boolean(),
});
export type TripShipment = z.infer<typeof tripShipmentSchema>;
export const tripDetailSchema = tripSchema.extend({
  /** بعد الانطلاق، لمن يعتمد الكلفة وفي نطاقه فرع الانطلاق. */
  canChangeCost: z.boolean(),
  shipments: z.array(tripShipmentSchema),
});
export type TripDetail = z.infer<typeof tripDetailSchema>;

export const TRIP_COSTS = { none: "بلا كلفة", changed: "غُيّرت كلفتها" } as const;
export const tripListQuery = z.object({
  branchId: idText.optional(),
  /** من فرع إلى فرع، وما انطلق في هذه الأيام: ما يفتحه تقرير كلفة النقل */
  fromBranchId: idText.optional(),
  toBranchId: idText.optional(),
  leftFrom: dayText.optional(),
  leftTo: dayText.optional(),
  cost: z.enum(["none", "changed"]).optional(),
  /** القادمة إلى الفرع أو الخارجة منه */
  heading: z.enum(["in", "out"]).optional(),
  status: z.enum(TRIP_STATUSES).optional(),
  cursor: idText.optional(),
});
export const tripListSchema = z.object({
  items: z.array(tripSchema),
  nextCursor: z.number().int().nullable(),
});

export const BAG_STATUSES = ["open", "sealed", "on_trip", "opened"] as const;
export const BAG_STATUS_LABELS: Record<(typeof BAG_STATUSES)[number], string> = {
  open: "يُملأ الآن",
  sealed: "مغلق، ينتظر الرحلة",
  on_trip: "في رحلة",
  opened: "فُتح في فرع الوصول",
};
export const bagCreateBody = z.object({ fromBranchId: id, toBranchId: id });
export const bagSchema = z.object({
  id,
  ...bagCreateBody.shape,
  code: z.string(),
  fromBranchName: z.string(),
  toBranchName: z.string(),
  status: z.enum(BAG_STATUSES),
  tripId: id.nullable(),
  count: z.number().int(),
  createdAt: z.string(),
});
export type Bag = z.infer<typeof bagSchema>;
export const bagListQuery = z.object({ branchId: idText.optional() });
