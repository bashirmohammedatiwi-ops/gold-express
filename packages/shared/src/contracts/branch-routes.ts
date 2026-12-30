/** المسارات بين الفروع: من يحمل، وكم يكلّف، ومتى */
import { z } from "zod";
import { CARRIED_BY_CODES, MOST_ROUTE_COST, MOST_TRIP_COST } from "../branch-routes.ts";
import { amount, id, idText, optionalText } from "./fields.ts";
import { reportQuery } from "./reports.ts";

const costPerShipment = amount.max(MOST_ROUTE_COST, "الكلفة عن الشحنة الواحدة كبيرة جداً");

export const branchRouteFields = z.object({
  carriedBy: z.enum(CARRIED_BY_CODES, "اختر من يحملها"),
  haulerName: optionalText(80),
  driverId: z.uuid().nullable(),
  costCenter: costPerShipment,
  costOutskirts: costPerShipment,
  costTrip: amount.max(MOST_TRIP_COST, "كلفة الرحلة كبيرة جداً"),
  /** 0 الأحد. الفارغة كل يوم */
  days: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  leavesAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "اختر الساعة")
    .nullable(),
  hours: z.number().int("اكتب عدد الساعات").min(1).max(240, "أطول طريق 240 ساعة").nullable(),
});
type RouteFields = Pick<z.output<typeof branchRouteFields>, "carriedBy" | "haulerName">;
/** من ليس مندوبنا يُكتب اسمه، فيُعرف من يُتصل به */
export function named<T extends RouteFields>(route: T, ctx: z.RefinementCtx): T {
  if (route.carriedBy === "courier") return { ...route, haulerName: null };
  if (route.haulerName === null) {
    ctx.addIssue({ code: "custom", path: ["haulerName"], message: "اكتب اسم من يحملها" });
  }
  return route;
}

export const branchRouteCreateBody = branchRouteFields
  .extend({
    fromBranchId: id,
    toBranchId: id,
    /** المسار نفسه في الرجوع، بلا مندوبه: مندوب الربط من فرع الانطلاق */
    bothWays: z.boolean(),
  })
  .transform(named);
export const branchRouteBody = branchRouteFields.extend({ isActive: z.boolean() }).transform(named);

export const branchRouteSchema = z.object({
  id,
  fromBranchId: id,
  fromBranchName: z.string(),
  toBranchId: id,
  toBranchName: z.string(),
  carriedBy: z.enum(CARRIED_BY_CODES),
  haulerName: z.string().nullable(),
  driverId: z.uuid().nullable(),
  driverName: z.string().nullable(),
  /** null لمن لا يرى كلفة الشركة */
  costCenter: z.number().int().nullable(),
  costOutskirts: z.number().int().nullable(),
  costTrip: z.number().int().nullable(),
  days: z.array(z.number().int()),
  leavesAt: z.string().nullable(),
  hours: z.number().int().nullable(),
  isActive: z.boolean(),
});
export type BranchRoute = z.infer<typeof branchRouteSchema>;

export const branchRouteListQuery = z.object({
  /** يخرج منه أو يصل إليه */
  branchId: idText.optional(),
  fromBranchId: idText.optional(),
  toBranchId: idText.optional(),
  carriedBy: z.enum(CARRIED_BY_CODES).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export const branchRouteListSchema = z.object({
  items: z.array(branchRouteSchema),
  total: z.number().int(),
});
export type BranchRouteList = z.infer<typeof branchRouteListSchema>;

/** كلفة النقل: كل مسار، أو كل فرع بما خرج منه */
export const TRANSPORT_LEVELS = { route: "المسارات", branch: "الفروع" } as const;
export type TransportLevel = keyof typeof TRANSPORT_LEVELS;
export const transportReportQuery = reportQuery.and(
  z.object({
    by: z.enum(["route", "branch"]).default("route"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
  }),
);
export type TransportReportQuery = z.output<typeof transportReportQuery>;
const count = z.number().int();
const transportCounts = z.object({
  trips: count,
  shipments: count,
  outskirts: count,
  cost: count,
  /** رحلات غيّر أحد كلفتها، ورحلات بلا كلفة لأن فرعيها بلا مسار */
  changed: count,
  uncosted: count,
  /** ما دفعه الفرع نقداً على النقل في الأيام نفسها. null في المسارات: المصروف على الفرع كله */
  paid: count.nullable(),
});
export const transportReportSchema = z.object({
  items: z.array(
    transportCounts.extend({
      fromBranchId: id,
      fromBranchName: z.string(),
      toBranchId: id.nullable(),
      toBranchName: z.string().nullable(),
    }),
  ),
  total: transportCounts,
  rows: count,
});
export type TransportReport = z.infer<typeof transportReportSchema>;
export type TransportRow = TransportReport["items"][number];
