/** إقفال يوم الفرع: المندوبون، ثم جرد كل صندوق، ثم اعتماد المدير. اليوم المقفل لا يُفتح */
import { z } from "zod";
import { cashCountSchema, DESK_STATES, noteCounts } from "./cash.ts";
import { id, idText, optionalText, text } from "./fields.ts";

export const boxCheckSchema = z.object({
  id,
  branchId: id.nullable(),
  ownerId: z.uuid(),
  ownerName: z.string(),
  branchName: z.string().nullable(),
  counts: z.array(cashCountSchema),
  expected: z.number().int(),
  counted: z.number().int(),
  difference: z.number().int(),
  checkedAt: z.string(),
  /** من ينتظره الجرد: صاحبه يثبّت الفرق، أو شاهد على جرد صندوق غائب. null بعد أن يُقفل */
  waitsFor: z.enum(["owner", "witness"]).nullable(),
  closedAt: z.string().nullable(),
  note: z.string().nullable(),
  caseId: id.nullable(),
});
export type BoxCheck = z.infer<typeof boxCheckSchema>;
export const boxCheckBody = z.object({ notes: noteCounts });
export const boxCheckAcceptBody = z.object({ note: text(400, 3) });
/** صاحبه غائب، فيعدّه المدير، ثم يشهد غيره من حسابه */
export const absentBoxBody = z.object({ ownerId: z.uuid(), branchId: id, notes: noteCounts });
export const boxWitnessBody = z.object({
  /** يستلم النقد إلى صندوقه، أو يشهد فقط ويبقى النقد في مكانه */
  takesCash: z.boolean(),
  note: text(400, 3),
});
export const boxCheckListQuery = z.object({
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const boxCheckListSchema = z.object({
  items: z.array(boxCheckSchema),
  nextCursor: z.number().int().nullable(),
});

export const BOX_STATE_LABELS = {
  waiting: "ينتظر الجرد",
  difference: "فيه فرق لم يُثبّت",
  witness: "عُدّ وينتظر شاهداً",
  checked: "جُرد",
} as const;
export type BoxState = keyof typeof BOX_STATE_LABELS;
const BOX_STATES = Object.keys(BOX_STATE_LABELS) as [BoxState, ...BoxState[]];

export const branchDayNowSchema = z.object({
  day: z.string(),
  closedAt: z.string().nullable(),
  /** من بقي نقده أو يومه مفتوحاً. من له قضية انقطاع لا يوقف الإقفال */
  couriers: z.array(
    z.object({
      courierId: z.uuid(),
      courierName: z.string(),
      state: z.enum(DESK_STATES),
      absentCaseId: id.nullable(),
    }),
  ),
  boxes: z.array(
    z.object({
      ownerId: z.uuid(),
      ownerName: z.string(),
      state: z.enum(BOX_STATES),
      counted: z.number().int().nullable(),
    }),
  ),
  /** لا يوقفه شيء، وهذا المستخدم يستطيع إقفاله */
  canClose: z.boolean(),
});
export type BranchDayNow = z.infer<typeof branchDayNowSchema>;

/** حركة نقد الفرع في هذا اليوم. المجموع من أول اليوم إلى آخره يساوي ما بقي */
export const daySumsSchema = z.object({
  opening: z.number().int(),
  couriers: z.number().int(),
  funded: z.number().int(),
  payouts: z.number().int(),
  expenses: z.number().int(),
  sent: z.number().int(),
  other: z.number().int(),
  closing: z.number().int(),
});
export type DaySums = z.infer<typeof daySumsSchema>;
export const DAY_SUM_LABELS: Record<keyof DaySums, string> = {
  opening: "أول اليوم",
  couriers: "من المندوبين",
  funded: "من الإدارة",
  payouts: "دُفع للتجار",
  expenses: "مصروفات",
  sent: "وُرّد للإدارة",
  other: "فروقات وتسويات",
  closing: "آخر اليوم",
};

export const branchDaySchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  day: z.string(),
  closedAt: z.string(),
  closedByName: z.string(),
  sums: daySumsSchema,
  /** مندوبون أُقفل اليوم وهم منقطعون */
  absent: z.number().int(),
  note: z.string().nullable(),
});
export type BranchDay = z.infer<typeof branchDaySchema>;
export const branchDayQuery = z.object({ branchId: idText });
export const branchDayListQuery = z.object({
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const branchDayListSchema = z.object({
  items: z.array(branchDaySchema),
  nextCursor: z.number().int().nullable(),
});
export const branchDayBody = z.object({ branchId: id, note: optionalText(400) });
export const absenceBody = z.object({ note: text(400, 3) });
