import { SEES_CASH, SEES_PAYOUTS, type Tab } from "./nav-tabs";

/** شاشات التفاصيل ذات قواعد مختلفة عن قوائمها، ولا تُعرض وحدها في الفهرس. */
export const EXTRA_ROUTES: readonly Tab[] = [
  {
    href: "/handovers/:id",
    label: "العد مع التجار",
    needsAny: ["shipments.carry", "shipments.store", "couriers.supervise", "branches.read"],
  },
  { href: "/branches/:id/edit", label: "تعديل الفرع", needsAny: ["branches.write"] },
  { href: "/branches/:id/close", label: "إغلاق الفرع", needsAny: ["branches.write"] },
  {
    href: "/tickets/assistant",
    label: "مراجعة المساعد",
    needsAny: ["tickets.work"],
    isCompanyWide: true,
  },
  {
    href: "/cash/:id",
    label: "استلام نقد مندوب",
    needsAny: ["cash.receive", "couriers.supervise", "money.read", "shipments.carry"],
  },
  {
    href: "/remit/:id",
    label: "التوريد",
    needsAny: [...SEES_CASH, "couriers.witness"],
  },
  {
    href: "/couriers/:id",
    label: "يوم المندوب",
    needsAny: ["branches.read", "couriers.witness", "couriers.supervise", "shipments.carry"],
  },
  {
    href: "/merchants/:id/money",
    label: "حساب التاجر",
    needsAny: [...SEES_PAYOUTS, "merchants.write"],
  },
  {
    href: "/carriers/:id",
    label: "شركة توصيل",
    needsAny: [
      "partners.write",
      "money.read",
      "cash.receive",
      "shipments.store",
      "shipments.follow_up",
    ],
  },
  {
    href: "/carriers/:id/setup",
    label: "إعداد شركة التوصيل",
    needsAny: ["partners.write"],
    isCompanyWide: true,
  },
  {
    href: "/carriers/:id/account",
    label: "حساب شركة التوصيل",
    needsAny: ["partners.write", "money.read", "cash.receive"],
    isCompanyWide: true,
  },
];
/** صفحة التفاصيل تشترك مع القائمة في إذن القراءة هنا فقط. يُفحص المورد ونطاقه على الخادم. */
export const SAME_READ = new Set([
  "/agreements",
  "/cases",
  "/company-goods",
  "/manifests",
  "/merchants",
  "/scans",
  "/shipments",
  "/shipments/files",
  "/tickets",
  "/trips",
  "/users",
]);
