import type { Permission } from "./access.ts";

interface Need {
  label: string;
  why: string;
  /** من يملكها يكمل السطر. غيره يقرأ من يسأل */
  permission: Permission;
  /** يعمل الفرع بدونه، ويعمل به أحسن */
  isAdvice?: true;
}

/** ما يحتاجه الفرع قبل أن يعمل. القائمة نفسها أمام من يفتحه، وعلى صفحته ورئيسية مديره حتى تكتمل */
const NEEDS = {
  manager: {
    label: "مدير الفرع",
    why: "يدير موظفيه ويوافق على دفعاته",
    permission: "users.write",
  },
  store: {
    label: "من يعمل في المخزن",
    why: "يستلم الشحنات ويخرجها",
    permission: "users.write",
  },
  cashier: { label: "من يستلم النقد", why: "يعدّ نقد المندوبين", permission: "users.write" },
  courier: { label: "مندوب", why: "يوصل الشحنات ويحمل الرحلات", permission: "users.write" },
  areas: {
    label: "مناطق يوصل إليها",
    why: "بلا منطقة لا تصله شحنة",
    permission: "prices.write",
  },
  prices: {
    label: "سعر لكل مناطقه",
    why: "بلا سعر لا تُقبل شحنة إليها",
    permission: "prices.write",
  },
  covered: {
    label: "مندوب لكل منطقة",
    why: "يوزّع النظام شحناتها عليه بضغطة",
    permission: "couriers.supervise",
    isAdvice: true,
  },
  commission: {
    label: "أجر لكل مندوب",
    why: "عمولة أو راتب، له أو لمندوبي الفرع كلهم",
    permission: "cash.approve",
    isAdvice: true,
  },
  box: {
    label: "أول عدّ للصندوق",
    why: "يبدأ الصندوق من رقم معدود، ولو كان فارغاً",
    permission: "cash.receive",
    isAdvice: true,
  },
  merchants: {
    label: "أول تاجر",
    why: "بلا تاجر يوصل الفرع شحنات الفروع الأخرى وحدها",
    permission: "merchants.write",
    isAdvice: true,
  },
  routes: {
    label: "مسار منه ومسار إليه",
    why: "تأخذ الرحلات منهما من يحملها وكلفتها. بلا مسار تبقى بلا كلفة",
    permission: "branches.write",
    isAdvice: true,
  },
  phone: {
    label: "هاتف الفرع",
    why: "يتصل به المندوب والتاجر",
    permission: "branches.write",
    isAdvice: true,
  },
  emergency: {
    label: "رقم الإسعاف",
    why: "يؤكده مدير الفرع بمكالمة",
    permission: "branches.write",
    isAdvice: true,
  },
} as const satisfies Record<string, Need>;
export type BranchNeed = keyof typeof NEEDS;
export const BRANCH_NEEDS: Record<BranchNeed, Need> = NEEDS;
export const BRANCH_NEED_CODES = Object.keys(BRANCH_NEEDS) as [BranchNeed, ...BranchNeed[]];

/** ما لا يعمل الفرع بدونه من هذه. وحده يمنع كلمة «جاهز» */
export const blocking = (missing: readonly BranchNeed[]): BranchNeed[] =>
  missing.filter((need) => !BRANCH_NEEDS[need].isAdvice);
/** يعمل بدونه. يبقى في القائمة حتى يكتمل أو يخفيه المدير */
export const advice = (missing: readonly BranchNeed[]): BranchNeed[] =>
  missing.filter((need) => BRANCH_NEEDS[need].isAdvice);
