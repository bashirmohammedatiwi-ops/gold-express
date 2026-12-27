/** أرقام الرئيسية والفروع */

import { z } from "zod";
import { id, idText, searchText } from "./fields.ts";
import { BRANCH_STAGES } from "./organization.ts";

const dayFlow = z.object({
  created: z.number().int(),
  outForDelivery: z.number().int(),
  delivered: z.number().int(),
  /** المسلّم من الشحنات التي خرجت في هذا اليوم، حتى لو سُلّم بعده */
  deliveredOfOut: z.number().int(),
  /** المسلّم بقرار مدير الفرع، وهو داخل في «المسلّم» */
  forced: z.number().int(),
  /** محاولات سُجلت لها نتيجة غير التسليم */
  failed: z.number().int(),
  returned: z.number().int(),
  /** المبلغ المقبوض من الزبائن. null مخفي عمّن يعدّ نقد المندوبين حتى يُعدّ */
  collected: z.number().int().nullable(),
});
export type DayFlow = z.infer<typeof dayFlow>;

/** «الآن»: أين تقف الشحنات المفتوحة */
const standing = z.object({
  fresh: z.number().int(),
  pickedUp: z.number().int(),
  atWarehouse: z.number().int(),
  inTransit: z.number().int(),
  outForDelivery: z.number().int(),
  /** مفتوحة وبلا حركة أكثر من LATE_HOURS */
  late: z.number().int(),
  needsArea: z.number().int(),
});
export type Standing = z.infer<typeof standing>;

export const LATE_HOURS = 24;
export const WEEK_DAYS = 7;

const dayFilters = { regionId: idText.optional(), day: z.iso.date().optional() };
export const overviewQuery = z.object({ ...dayFilters, branchId: idText.optional() });
const named = z.object({ id, name: z.string() });

export const overviewSchema = z.object({
  /** اليوم المطلوب بتوقيت بغداد */
  day: z.string(),
  flow: dayFlow,
  previous: dayFlow,
  /** سبعة أيام آخرها اليوم المطلوب */
  week: z.array(
    z.object({ day: z.string(), delivered: z.number().int(), failed: z.number().int() }),
  ),
  now: standing,
  regions: z.array(
    named.extend({
      branchCount: z.number().int(),
      outForDelivery: z.number().int(),
      deliveredOfOut: z.number().int(),
      delivered: z.number().int(),
      failed: z.number().int(),
    }),
  ),
  mostLate: named.extend({ late: z.number().int() }).nullable(),
  withoutManager: z.object({ count: z.number().int(), first: named.nullable() }),
  /** عملت في day ولم تُقفله، وأسماء أولها. null لمن لا يرى نقد الفروع */
  unclosed: z
    .object({ day: z.string(), count: z.number().int(), first: z.array(named) })
    .nullable(),
  /** ما زالت تعمل بنظامين، فالأرقام هنا بعض عملها. وأسماء أولها */
  twoSystems: z.object({ count: z.number().int(), first: z.array(named) }),
  /** لمن يحق له رؤية الفريق فقط */
  team: z
    .object({
      active: z.number().int(),
      couriers: z.number().int(),
      withoutMfa: z.number().int(),
      neverSignedIn: z.number().int(),
      /** أُعيد ضبط خطوتيهم خلال آخر 24 ساعة */
      mfaResets: z.number().int(),
    })
    .nullable(),
});
export type Overview = z.infer<typeof overviewSchema>;

/** تُكتب فوق الأرقام حتى لا تُقرأ كأنها كل عمل الشركة. null إذا انتقلت الفروع كلها */
export function newSystemOnly({ count, first }: Overview["twoSystems"]): string | null {
  if (count === 0) return null;
  const names = first.map(({ name }) => name).join("، ");
  const rest = count > first.length ? `، وغيرها (${count})` : "";
  return `هذه أرقام النظام الجديد وحده. ما زال النظام القديم يعمل في: ${names}${rest}`;
}

export const BRANCH_FILTERS = ["all", "unclosed", "late", "headless", "stopped"] as const;
export type BranchFilter = (typeof BRANCH_FILTERS)[number];
export const branchBoardQuery = z.object({
  ...dayFilters,
  branchId: idText.optional(),
  q: searchText,
  show: z.enum(BRANCH_FILTERS).default("all"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
});
export const branchBoardSchema = z.object({
  /** الأكثر تأخراً أولاً */
  items: z.array(
    z.object({
      id,
      code: z.string(),
      name: z.string(),
      regionName: z.string().nullable(),
      managerName: z.string().nullable(),
      staffCount: z.number().int(),
      isActive: z.boolean(),
      stage: z.enum(BRANCH_STAGES),
      pausedReason: z.string().nullable(),
      late: z.number().int(),
      atWarehouse: z.number().int(),
      /** عند المندوبين الآن */
      outNow: z.number().int(),
      /** خرج في اليوم المطلوب */
      outForDelivery: z.number().int(),
      deliveredOfOut: z.number().int(),
      delivered: z.number().int(),
      failed: z.number().int(),
      collected: z.number().int().nullable(),
      /** null إذا لم يعمل أمس، أو لا يرى القارئ نقد الفروع */
      isYesterdayClosed: z.boolean().nullable(),
    }),
  ),
  total: z.number().int(),
  counts: z.record(z.enum(BRANCH_FILTERS), z.number().int()),
  /** اليوم الذي يُسأل هل أُقفل. ليس أمس دائماً: قبل السادسة صباحاً لم ينتهِ أمس */
  closingDay: z.string(),
});
export type BranchBoard = z.infer<typeof branchBoardSchema>;

/** مندوبو فرع واحد اليوم */
export const branchCourierSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  /** بعهدته الآن */
  holding: z.number().int(),
  deliveredToday: z.number().int(),
  collectedToday: z.number().int().nullable(),
});
export type BranchCourier = z.infer<typeof branchCourierSchema>;
