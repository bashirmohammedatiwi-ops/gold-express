/** الراجع في الفرع: أين كل واحدة، ولمن تذهب، وما الخطوة التالية */
import { z } from "zod";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { id, idText } from "./fields.ts";
import { storeWorkItemSchema } from "./store-work.ts";

export const RETURN_LISTS = [
  "in_store",
  "of_branches",
  "to_branches",
  "from_branches",
  "to_merchants",
] as const;
export type ReturnList = (typeof RETURN_LISTS)[number];
export const RETURN_LIST_LABELS: Record<ReturnList, string> = {
  in_store: "كل الراجع في المخزن",
  of_branches: "رواجع فروع في المخزن",
  to_branches: "جاهز لتسليم الفروع",
  from_branches: "استلام من الفروع",
  to_merchants: "لم يُسلَّم للتاجر بعد",
};
/** ما تعدّه كل قائمة بالضبط، تحت اسمها */
export const RETURN_LIST_HINTS: Record<ReturnList, string> = {
  in_store: "كل راجع على رفوف هذا المخزن الآن، لتجارنا ولفروع أخرى.",
  of_branches:
    "راجع على رفوفنا وتجاره في فروع أخرى، ومنه ما لا يخرج الآن: في كيس مفتوح أو عليه بلاغ.",
  to_branches: "راجع الفروع الأخرى الذي يمكن تحميله في رحلة الآن.",
  from_branches: "راجع حُمّل في رحلة إلى هذا الفرع ولم نستلمه بعد.",
  to_merchants: "كل راجع لتجار هذا الفرع لم يستلموه، أينما كان الآن.",
};

/** رجعت كلها، أو رجع قسم منها بعد تسليم الباقي */
export const RETURN_SIZES = ["whole", "part"] as const;
export type ReturnSize = (typeof RETURN_SIZES)[number];
export const RETURN_SIZE_LABELS: Record<ReturnSize, string> = { whole: "كلي", part: "جزئي" };

/** أين هي من هذا الفرع، وما يمنع خروجها */
export const RETURN_STAGES = [
  "on_shelf",
  "missing",
  "in_open_bag",
  "with_merchant",
  "on_trip",
  "other_store",
  "with_courier",
] as const;
export type ReturnStage = (typeof RETURN_STAGES)[number];

export const returnRowSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  merchantName: z.string(),
  storeName: z.string().nullable(),
  /** فرع التاجر الذي تعود إليه */
  originBranchName: z.string(),
  size: z.enum(RETURN_SIZES),
  reason: z.enum(FAILURE_REASON_CODES).nullable(),
  stage: z.enum(RETURN_STAGES),
  /** اسم ما هي فيه: الكيس، أو الفرع، أو المندوب، أو سائق الرحلة */
  place: z.string().nullable(),
  tripId: id.nullable(),
  /** منذ متى هي في هذه المرحلة */
  since: z.string(),
});
export type ReturnRow = z.infer<typeof returnRowSchema>;

const STAGE_TEXTS: Record<ReturnStage, (place: string, tripId: number | null) => string> = {
  on_shelf: () => "على الرف",
  missing: () => "عليها بلاغ فقدان",
  in_open_bag: (bag) => `في كيس مفتوح ${bag}`,
  with_merchant: () => "خرجت إلى تاجرها، وتنتظر تأكيده",
  on_trip: (driver, tripId) => `في رحلة ${tripId} مع ${driver}`,
  other_store: (branch) => `في مخزن ${branch}`,
  with_courier: (courier) => `مع ${courier}`,
};
export const returnPlaceText = ({
  stage,
  place,
  tripId,
}: Pick<ReturnRow, "stage" | "place" | "tripId">): string =>
  STAGE_TEXTS[stage](place ?? "", tripId);

export const returnListQuery = z.object({
  branchId: idText,
  list: z.enum(RETURN_LISTS),
  size: z.enum(RETURN_SIZES).optional(),
  /** ما يذهب إلى جهة واحدة، أو يأتي في رحلة واحدة */
  merchantId: idText.optional(),
  toBranchId: idText.optional(),
  tripId: idText.optional(),
  cursor: z.string().max(60).optional(),
});
export const returnFiltersQuery = returnListQuery.omit({ cursor: true });
export const returnListSchema = z.object({
  items: z.array(returnRowSchema),
  nextCursor: z.string().nullable(),
});

export const returnCountsQuery = z.object({ branchId: idText });
export const returnCountsSchema = z.record(z.enum(RETURN_LISTS), z.number().int());
export type ReturnCounts = z.infer<typeof returnCountsSchema>;

/** لكل جهة في القائمة ما ينتظرها، بشكل عمل المخزن نفسه فيُفتح مسحه مثله. done ما لا يخرج الآن */
export const returnGroupsQuery = returnListQuery.pick({ branchId: true, list: true });
export const returnGroupSchema = storeWorkItemSchema.omit({ done: true }).extend({
  /** كل ما لهذه الجهة في القائمة. وwaiting ما يُمسح منه الآن */
  count: z.number().int(),
});
export type ReturnGroup = z.infer<typeof returnGroupSchema>;
