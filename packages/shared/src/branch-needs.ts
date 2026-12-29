/** ما يحتاجه الفرع قبل أن يبدأ. القائمة نفسها أمام من يفتحه، وعلى صفحته حتى يبدأ */
export const BRANCH_NEEDS = {
  manager: { label: "مدير الفرع", why: "يدير موظفيه ويوافق على دفعاته" },
  store: { label: "من يعمل في المخزن", why: "يستلم الشحنات ويخرجها" },
  cashier: { label: "من يستلم النقد", why: "يعدّ نقد المندوبين" },
  courier: { label: "مندوب", why: "يوصل الشحنات ويحمل الرحلات" },
  routes: { label: "مسار منه ومسار إليه", why: "تأخذ الرحلات منهما من يحملها وكلفتها" },
  areas: { label: "مناطق يوصل إليها", why: "بلا منطقة لا تصله شحنة" },
  prices: { label: "سعر لكل مناطقه", why: "بلا سعر لا تُقبل شحنة إليها" },
  phone: { label: "هاتف الفرع", why: "يتصل به المندوب والتاجر" },
  emergency: { label: "رقم الإسعاف", why: "يؤكده مدير الفرع بمكالمة" },
} as const;
export type BranchNeed = keyof typeof BRANCH_NEEDS;
export const BRANCH_NEED_CODES = Object.keys(BRANCH_NEEDS) as [BranchNeed, ...BranchNeed[]];
/** يبدأ بدونها، وتبقى في القائمة حتى تُكتب */
const MAY_WAIT: readonly BranchNeed[] = ["phone", "emergency"];

/** ما يمنع بدايته من هذه */
export const blocking = (missing: readonly BranchNeed[]): BranchNeed[] =>
  missing.filter((need) => !MAY_WAIT.includes(need));
