/** المصروفات: يعدّها المحاسب، ويوافق غيره ضمن حده، ثم يخرج نقدها من الصندوق */
import { z } from "zod";
import { amount, id, idText, optionalText, text } from "./fields.ts";

export const EXPENSE_CATEGORIES = {
  rent: "إيجار",
  salaries: "رواتب وأجور",
  fuel: "وقود",
  vehicles: "صيانة سيارات",
  utilities: "كهرباء وماء وإنترنت",
  supplies: "مواد ومستلزمات",
  repairs: "صيانة المكان",
  hospitality: "ضيافة",
  fees: "رسوم ومعاملات",
  other: "أخرى",
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;
export const EXPENSE_CATEGORY_CODES = Object.keys(EXPENSE_CATEGORIES) as [
  ExpenseCategory,
  ...ExpenseCategory[],
];

export const EXPENSE_STATUS_LABELS = {
  requested: "ينتظر الموافقة",
  approved: "ينتظر الدفع",
  paid: "مدفوع",
  rejected: "مرفوض",
  cancelled: "ملغى",
} as const;
export type ExpenseStatus = keyof typeof EXPENSE_STATUS_LABELS;
export const EXPENSE_STATUSES = Object.keys(EXPENSE_STATUS_LABELS) as [
  ExpenseStatus,
  ...ExpenseStatus[],
];
export const EXPENSE_ACTIONS = ["approve", "reject", "pay", "cancel"] as const;
export type ExpenseAction = (typeof EXPENSE_ACTIONS)[number];

export const expenseSchema = z.object({
  id,
  /** null مصروف الإدارة العامة */
  branchId: id.nullable(),
  branchName: z.string().nullable(),
  category: z.enum(EXPENSE_CATEGORY_CODES),
  amount: z.number().int(),
  description: z.string(),
  /** رقم الوصل الورقي */
  receipt: z.string().nullable(),
  status: z.enum(EXPENSE_STATUSES),
  preparedByName: z.string(),
  createdAt: z.string(),
  decidedByName: z.string().nullable(),
  paidByName: z.string().nullable(),
  paidAt: z.string().nullable(),
  note: z.string().nullable(),
  /** فوق حد مدير الفرع، فيوافق الإقليم أو الإدارة */
  isAboveLimit: z.boolean(),
  actions: z.array(z.enum(EXPENSE_ACTIONS)),
});
export type Expense = z.infer<typeof expenseSchema>;

export const expenseBody = z.object({
  branchId: id.nullable(),
  category: z.enum(EXPENSE_CATEGORY_CODES, "اختر البند"),
  amount: amount.min(1, "اكتب المبلغ"),
  description: text(400, 3),
  receipt: optionalText(40),
});
export const expenseNoteBody = z.object({ note: text(400, 3) });
export const expenseListQuery = z.object({
  branchId: idText.optional(),
  status: z.enum(EXPENSE_STATUSES).optional(),
  category: z.enum(EXPENSE_CATEGORY_CODES).optional(),
  cursor: idText.optional(),
});
export const expenseListSchema = z.object({
  items: z.array(expenseSchema),
  nextCursor: z.number().int().nullable(),
});
