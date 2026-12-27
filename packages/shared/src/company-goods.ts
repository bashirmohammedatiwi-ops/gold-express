/**
 * بضاعة صارت للشركة: تالف دفعنا قيمته، وشحنة وُجدت واحتفظ تاجرها بالتعويض، وقطع باقية من تسليم
 * جزئي دفعنا فرقه. لا تخرج إلا بقرار الإدارة، وثمنها يغطي كلفتنا أولاً ثم يخفض ما تحمله غيرنا.
 */

export const GOODS_KINDS = {
  damaged: "تالفة دفعنا قيمتها",
  found: "وُجدت واحتفظ التاجر بتعويضها",
  leftover: "قطع باقية دفعنا فرقها",
} as const;
export type GoodsKind = keyof typeof GOODS_KINDS;
export const GOODS_KIND_CODES = Object.keys(GOODS_KINDS) as [GoodsKind, ...GoodsKind[]];

export const GOODS_STATUSES = {
  awaited: "لم تصل المخزن بعد",
  stored: "في المخزن",
  theirs: "لشركة التوصيل، تنتظر تسليمها",
  given: "سُلّمت لشركة التوصيل",
  sold: "بيعت",
  destroyed: "أُتلفت",
  returned: "أُعيدت إلى تاجرها",
  lost: "لم تصل",
} as const;
export type GoodsStatus = keyof typeof GOODS_STATUSES;
export const GOODS_STATUS_CODES = Object.keys(GOODS_STATUSES) as [GoodsStatus, ...GoodsStatus[]];

export const GOODS_ACTIONS = { sell: "بيع", destroy: "إتلاف" } as const;
export type GoodsAction = keyof typeof GOODS_ACTIONS;
export const GOODS_ACTION_CODES = Object.keys(GOODS_ACTIONS) as [GoodsAction, ...GoodsAction[]];

export const GOODS_DECISION_STATUSES = {
  waiting: "ينتظر الموافقة",
  approved: "وُوفق عليه، وينتظر التنفيذ",
  refused: "رُفض",
  cancelled: "أُلغي",
  done: "نُفذ",
} as const;
export type GoodsDecisionStatus = keyof typeof GOODS_DECISION_STATUSES;
export const GOODS_DECISION_STATUS_CODES = Object.keys(GOODS_DECISION_STATUSES) as [
  GoodsDecisionStatus,
  ...GoodsDecisionStatus[],
];

/** فوقه يقرر شخصان في الإدارة */
export const GOODS_ONE_PERSON_LIMIT = 500_000;
/** بعدها تُفتح قضية لما لم يصل المخزن */
export const GOODS_ARRIVE_DAYS = 7;
/** بلا قرار هذه المدة من يوم يمكن بيعها تظهر للإدارة */
export const GOODS_DECIDE_DAYS = 30;
/** أساس السعر متوسطها، كما في «سعر السوق» */
export const GOODS_QUOTES = 3;

export interface GoodsProposal {
  action: GoodsAction;
  isPerishable: boolean;
  isIntact: boolean;
  quotes: readonly number[];
  price: number | null;
}
export const averageOf = (quotes: readonly number[]): number =>
  quotes.reduce((sum, quote) => sum + quote, 0) / quotes.length;

/** كم شخصاً في الإدارة يوافق. cost ما دفعناه عنها */
export function goodsPeople(
  { action, isPerishable, isIntact, quotes, price }: GoodsProposal,
  cost: number,
): 1 | 2 {
  if (cost > GOODS_ONE_PERSON_LIMIT || isPerishable) return 2;
  if (action === "destroy") return isIntact ? 2 : 1;
  return price !== null && price < averageOf(quotes) / 2 ? 2 : 1;
}

/** من دفع قيمتها الآن */
export interface GoodsBearers {
  cost: number;
  /** ما تحمله موظف (ت2) */
  employee: number;
  /** ما تحملته شركة شريكة (ت4) */
  carrier: number;
}
/** ثمنها يغطي ما بقي علينا، والباقي يخفض ما تحمله غيرنا بنسبة كل منهما ولا يتجاوزه */
export function shareOfSale(
  { cost, employee, carrier }: GoodsBearers,
  price: number,
): { employee: number; carrier: number } {
  const borne = employee + carrier;
  const ours = Math.max(0, cost - borne);
  const shared = Math.min(borne, Math.max(0, price - ours));
  if (shared === 0) return { employee: 0, carrier: 0 };
  const forEmployee = Math.round((shared * employee) / borne);
  return { employee: forEmployee, carrier: shared - forEmployee };
}
