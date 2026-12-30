/** قائمة شحنات التاجر في واجهة الربط: البحث والتصفية والصفحات، وعدد كل حالة */
import { z } from "zod";
import { isoDayOf } from "../format.ts";
import { STATUSES } from "../shipment.ts";
import { addDays, daysBetween } from "../work-days.ts";
import { id, idText, phoneSchema, text } from "./fields.ts";
import { apiProblem, apiShipmentSchema } from "./public-api.ts";

/** أطول مدة تُعدّ أو تُطابق دفعة واحدة */
export const API_PERIOD_DAYS = 93;
/** ما تُعدّ شحناته إذا لم تُرسل أيام */
const USUAL_DAYS = 31;
export const API_LIST_PAGE = 100;

/** status=delivered,returned. الخطأ باسم الحقل كما أُرسل، لا برقم الحالة فيه */
const statuses = z.string().transform((list, ctx) => {
  const read = z.array(z.enum(STATUSES)).safeParse([...new Set(list.split(","))]);
  if (read.success) return read.data;
  ctx.addIssue(apiProblem("invalid"));
  return z.NEVER;
});
/** ما ليس يوماً يقف هنا، فلا تُحسب به المدة */
const day = z.iso.date({ abort: true }).optional();
/** أيام بغداد، والاثنان داخلان فيها */
const created = { created_from: day, created_to: day };

export const apiShipmentsQuery = z
  .object({
    /** رقم الطلب عند التاجر. كان وحده طريق هذا المسار، ويبقى كما كان */
    reference: text(60).optional(),
    phone: phoneSchema.optional(),
    status: statuses.optional(),
    store_id: idText.optional(),
    ...created,
    cursor: idText.optional(),
    limit: z.coerce.number().int().min(1).max(API_LIST_PAGE).default(50),
  })
  .superRefine(({ created_from: from, created_to: to }, ctx) => {
    if (from && to && from > to) ctx.addIssue(apiProblem("invalid", ["created_to"]));
  });
export type ApiShipmentsQuery = z.output<typeof apiShipmentsQuery>;
export const apiShipmentsSchema = z.object({
  /** الأحدث أولاً */
  items: z.array(apiShipmentSchema),
  /** يُرسل في cursor للصفحة التالية. null: انتهت */
  next: id.nullable(),
});
export type ApiShipmentList = z.infer<typeof apiShipmentsSchema>;

export const apiCountsQuery = z
  .object({ store_id: idText.optional(), ...created })
  .superRefine((query, ctx) => {
    const { from, to } = countedDays(query);
    if (from > to) ctx.addIssue(apiProblem("invalid", ["created_to"]));
    if (daysBetween(from, to) >= API_PERIOD_DAYS) {
      ctx.addIssue(apiProblem("period_too_long", ["created_from"]));
    }
  });
export type ApiCountsQuery = z.output<typeof apiCountsQuery>;
export function countedDays({
  created_from,
  created_to: to = isoDayOf(new Date()),
}: Pick<ApiCountsQuery, "created_from" | "created_to">): { from: string; to: string } {
  return { from: created_from ?? addDays(to, 1 - USUAL_DAYS), to };
}
export const apiCountsSchema = z.object({
  created_from: z.string(),
  created_to: z.string(),
  total: z.number().int(),
  /** المفتوحة التي في طريقها إلى التاجر. هي داخلة في عدد حالتها أيضاً */
  returning: z.number().int(),
  /** كل حالة، ولو كان عددها صفراً */
  statuses: z.record(z.enum(STATUSES), z.number().int()),
});
export type ApiCounts = z.infer<typeof apiCountsSchema>;
