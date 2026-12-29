/** المصروفات: يعدّها المحاسب، ويوافق غيره ضمن حده، ثم يخرج نقدها من الصندوق */
import { z } from "zod";
import { isoDayOf } from "../format.ts";
import { addDays } from "../work-days.ts";
import { amount, dayText, id, idText, optionalText, text } from "./fields.ts";
import { reportQuery } from "./reports.ts";

export const EXPENSE_CATEGORIES = {
  rent: "إيجار",
  salaries: "رواتب وأجور",
  transport: "نقل بين الفروع",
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

/** ما دُفع نقداً على النقل. كلفة الرحلة نفسها يحسبها مسارها، ولا تُطرح معه مرة ثانية */
export const TRANSPORT_CATEGORIES = [
  "transport",
  "fuel",
  "vehicles",
] as const satisfies ExpenseCategory[];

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

/** من أي يوم يُعدّ المصروف. إيجار تشرين يُكتب في كانون، فالأيام الثلاثة لا تتفق */
export const EXPENSE_DAYS = {
  spent: "يوم المصروف",
  entered: "يوم إدخاله",
  paid: "يوم دفعه",
} as const;
export type ExpenseDay = keyof typeof EXPENSE_DAYS;
const EXPENSE_DAY_CODES = Object.keys(EXPENSE_DAYS) as [ExpenseDay, ...ExpenseDay[]];
/** وصل أقدم من هذا يُراجع مع الإدارة قبل أن يُكتب */
export const EXPENSE_BACK_DAYS = 90;
export const firstExpenseDay = (today = isoDayOf(new Date())) => addDays(today, -EXPENSE_BACK_DAYS);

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
  /** اليوم الذي يخصه، كما في وصله */
  spentOn: z.string(),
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
  spentOn: z.iso
    .date("اختر اليوم")
    .prefault(() => isoDayOf(new Date()))
    .refine((day) => day <= isoDayOf(new Date()), "هذا اليوم لم يأتِ بعد")
    .refine((day) => day >= firstExpenseDay(), `أقدم يوم قبل ${EXPENSE_BACK_DAYS} يوماً`),
});
export const expenseNoteBody = z.object({ note: text(400, 3) });
export const expenseListQuery = z.object({
  /** مصروف واحد، لمن وصل إليه من حركة في الدفتر */
  id: idText.optional(),
  branchId: idText.optional(),
  status: z.enum(EXPENSE_STATUSES).optional(),
  category: z.enum(EXPENSE_CATEGORY_CODES).optional(),
  regionId: idText.optional(),
  /** مصروفات الإدارة العامة وحدها */
  office: z.stringbool().optional(),
  from: dayText.optional(),
  to: dayText.optional(),
  by: z.enum(EXPENSE_DAY_CODES).default("spent"),
  cursor: idText.optional(),
});
/** ما صُرف في هذه الأيام، بنداً بنداً */
export const expenseSumsQuery = reportQuery.safeExtend({
  office: z.stringbool().optional(),
  by: z.enum(EXPENSE_DAY_CODES).default("spent"),
});
const expenseSums = z.object({
  /** ما دُفع فعلاً، وعدده */
  paid: z.number().int(),
  count: z.number().int(),
  /** ما كُتب ولم يُدفع بعد */
  waiting: z.number().int(),
});
export const expenseSumsSchema = z.object({
  /** الأكبر أولاً */
  items: z.array(expenseSums.extend({ category: z.enum(EXPENSE_CATEGORY_CODES) })),
  total: expenseSums,
});
export type ExpenseSums = z.infer<typeof expenseSumsSchema>;
export const expenseListSchema = z.object({
  items: z.array(expenseSchema),
  nextCursor: z.number().int().nullable(),
});
