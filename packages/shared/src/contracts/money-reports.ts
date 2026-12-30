/** تقارير المال: الأرباح، والمركز المالي، وحساب الفروع مع الإدارة */
import { z } from "zod";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { ACCOUNT_KINDS, ENTRY_KIND_CODES } from "../money.ts";
import { paperSchema } from "../papers.ts";
import { PROFIT_PART_CODES } from "../profit.ts";
import { dayText, governorate, id, idText } from "./fields.ts";
import { reportQuery } from "./reports.ts";

const money = z.number().int();
const page = z.coerce.number().int().min(1).max(10_000).default(1);

/** الفرع ثم تجاره ثم شحنات كل تاجر، والمحافظة ثم فروعها */
export const PROFIT_LEVELS = {
  branch: "الفروع",
  governorate: "المحافظات",
  merchant: "التجار",
} as const;
export type ProfitLevel = keyof typeof PROFIT_LEVELS;
const LEVELS = Object.keys(PROFIT_LEVELS) as [ProfitLevel, ...ProfitLevel[]];

const profitPlace = {
  /** الإدارة العامة وحدها: مصروفاتها وما تحملته */
  office: z.stringbool().optional(),
  governorate: governorate.optional(),
  page,
};
/** تجار الشركة كلها وشحناتهم ملايين. تُفتح من فرع واحد */
const inOnePlace = {
  path: ["branchId"],
  message: "اختر الفرع أولاً",
};
export const profitQuery = reportQuery
  .safeExtend({ ...profitPlace, by: z.enum(LEVELS).default("branch") })
  .refine(({ by, branchId, office }) => by !== "merchant" || branchId || office, inOnePlace);
export type ProfitQuery = z.output<typeof profitQuery>;
export const profitLinesQuery = reportQuery
  .safeExtend({
    ...profitPlace,
    merchantId: idText.optional(),
    /** ما ليس لتاجر: مصروفات الفرع وفروقاته */
    noMerchant: z.stringbool().optional(),
  })
  // تاجر واحد له فهرسه، فتُفتح شحناته في كل الفروع معاً من ملفه
  .refine(({ branchId, office, merchantId }) => branchId || office || merchantId, inOnePlace);
export type ProfitLinesQuery = z.output<typeof profitLinesQuery>;

/** الكلف موجبة، وprofit الأجور ناقصها */
export const profitParts = z.object({
  ...(Object.fromEntries(PROFIT_PART_CODES.map((part) => [part, money])) as Record<
    (typeof PROFIT_PART_CODES)[number],
    typeof money
  >),
  profit: money,
});
export type ProfitParts = z.infer<typeof profitParts>;
const profitSums = profitParts.extend({
  /** من المصروفات: ما دُفع على النقل. ليست كلفة فوقها */
  transport: money,
  /** ما حسبته مسارات رحلاته التي خرجت. للعلم، ولا تُطرح: تُطرح حين تُدفع مصروفاً */
  tripCost: money,
});
export const profitReportSchema = z.object({
  items: z.array(
    profitSums.extend({
      /** الفرع أو التاجر. null للإدارة العامة، ولما ليس لتاجر */
      id: id.nullable(),
      governorate: z.enum(GOVERNORATE_CODES).nullable(),
      name: z.string(),
    }),
  ),
  total: profitSums,
  /** كل الصفوف، والتجار يأتون صفحة صفحة */
  count: z.number().int(),
});
export type ProfitReport = z.infer<typeof profitReportSchema>;
export type ProfitRow = ProfitReport["items"][number];

export const profitLinesSchema = z.object({
  items: z.array(
    profitParts.extend({
      /** آخر ما غيّر ربحها في هذه الأيام */
      at: z.string(),
      kind: z.enum(ENTRY_KIND_CODES),
      note: z.string().nullable(),
      paper: paperSchema.nullable(),
    }),
  ),
  total: profitParts,
  count: z.number().int(),
  /** اسم التاجر، فالشاشة تُفتح برابطها أيضاً */
  name: z.string().nullable(),
});
export type ProfitLines = z.infer<typeof profitLinesSchema>;
export type ProfitLine = ProfitLines["items"][number];

/** ما عندنا ولنا، ثم ما علينا، ثم ما بقي للشركة. مجموع الأول يساوي مجموع الاثنين */
export const POSITION_SIDES = {
  ours: "ما عندنا وما لنا",
  owed: "ما علينا",
  company: "ما بقي للشركة",
} as const;
export type PositionSide = keyof typeof POSITION_SIDES;
export const POSITION_ITEMS = {
  branch_boxes: { side: "ours", label: "صناديق الفروع" },
  office_box: { side: "ours", label: "صندوق الإدارة العامة" },
  bank: { side: "ours", label: "المصرف" },
  couriers: { side: "ours", label: "عند المندوبين" },
  on_the_way: { side: "ours", label: "في الطريق" },
  carriers_owe: { side: "ours", label: "عند شركات التوصيل" },
  advances: { side: "ours", label: "سلف التجار" },
  merchants_owe: { side: "ours", label: "على التجار" },
  employees_owe: { side: "ours", label: "على الموظفين" },
  differences: { side: "ours", label: "فروقات قيد التحقيق" },
  merchants_due: { side: "owed", label: "مستحق التجار" },
  commissions: { side: "owed", label: "عمولات المندوبين" },
  deposits: { side: "owed", label: "أمانات الزبائن" },
  carriers_due: { side: "owed", label: "لشركات التوصيل" },
  openings: { side: "company", label: "أرصدة من النظام القديم" },
  profit: { side: "company", label: "الربح منذ البداية" },
} as const satisfies Record<string, { side: PositionSide; label: string }>;
export type PositionItem = keyof typeof POSITION_ITEMS;
export const POSITION_ITEM_CODES = Object.keys(POSITION_ITEMS) as [PositionItem, ...PositionItem[]];

export const positionQuery = z.object({ day: dayText.prefault("today") });
/** بلا يوم: آخر يوم يحق له أن يراه */
export const positionDayQuery = z.object({ day: dayText.optional() });
export const positionSchema = z.object({
  day: z.string(),
  /** ما بعده فيه نقد سيعدّه من يسأل. null إذا كان يرى كل يوم */
  lastDay: z.string().nullable(),
  items: z.array(
    z.object({ item: z.enum(POSITION_ITEM_CODES), amount: money, count: z.number().int() }),
  ),
  totals: z.object({ ours: money, owed: money, company: money }),
  /** ما بين الطرفين. صفر دائماً، وغيره خلل يُراجع */
  difference: money,
});
export type Position = z.infer<typeof positionSchema>;
export const positionAccountsQuery = positionQuery.extend({
  item: z.enum(POSITION_ITEM_CODES, "اختر البند"),
  page,
});
export const positionAccountsSchema = z.object({
  items: z.array(
    z.object({
      accountId: id,
      kind: z.enum(ACCOUNT_KINDS),
      name: z.string(),
      branchId: id.nullable(),
      branchName: z.string().nullable(),
      userId: z.uuid().nullable(),
      merchantId: id.nullable(),
      amount: money,
    }),
  ),
  total: money,
  count: z.number().int(),
});
export type PositionAccounts = z.infer<typeof positionAccountsSchema>;
export type PositionAccount = PositionAccounts["items"][number];

/**
 * حساب كل فرع مع الإدارة العامة: ما ورّده، وما أُرسل إليه، بيوم الإرسال.
 * null حين يكون فيه نقد سيعدّه من يسأل، فلا يعرف كم أُرسل قبل أن يعدّه
 */
export const settlementsQuery = reportQuery;
const settlementSums = z.object({
  /** ما خرج من صناديق الفرع إلى الإدارة */
  remitted: money.nullable(),
  /** ما خرج من صندوق الإدارة إلى الفرع */
  funded: money.nullable(),
  /** أُرسل ولم يُستلم بعد، من الطرفين */
  onTheWay: money.nullable(),
  /** استُلم أقل مما أُرسل. ينتظر قضيته على من حمله */
  missing: money,
});
export type SettlementSums = z.infer<typeof settlementSums>;
export const settlementsSchema = z.object({
  items: z.array(
    settlementSums.extend({ id, name: z.string(), regionName: z.string().nullable() }),
  ),
  total: settlementSums,
});
export type Settlements = z.infer<typeof settlementsSchema>;
export type SettlementRow = Settlements["items"][number];

const sides = z.object({ debit: money, credit: money }).nullable();
export const settlementStatementSchema = z.object({
  branchName: z.string(),
  /** صافي ما أعطاه الفرع للإدارة قبل أول يوم. السالب أخذ أكثر مما أعطى */
  opening: money.nullable(),
  items: z.array(
    z.object({
      transferId: id,
      kind: z.enum(["remit", "fund"]),
      sentAt: z.string(),
      senderName: z.string().nullable(),
      receivedAt: z.string().nullable(),
      receiverName: z.string().nullable(),
      /** المدين ما دخل صندوق الطرف، والدائن ما خرج منه */
      branch: sides,
      office: sides,
      onTheWay: money.nullable(),
      missing: money,
      /** الصافي بعد هذا السطر */
      balance: money.nullable(),
    }),
  ),
  closing: money.nullable(),
  total: settlementSums,
});
export type SettlementStatement = z.infer<typeof settlementStatementSchema>;
export type SettlementLine = SettlementStatement["items"][number];
export const settlementStatementQuery = reportQuery.safeExtend({ branchId: idText });
