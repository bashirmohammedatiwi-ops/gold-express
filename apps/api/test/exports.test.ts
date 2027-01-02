import { randomUUID } from "node:crypto";
import { type AuditEntry, formatDate, type Merchant, type Shipment } from "@dahab/shared";
import { eq } from "drizzle-orm";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  advances,
  carrierBatches,
  cases,
  cashClosings,
  cashTransfers,
  charges,
  companyGoods,
  courierManifests,
  handovers,
  manifestItems,
  openingFiles,
  openings,
  payouts,
  shipments,
} from "../src/db/schema/index.ts";
import { type Cell, sheet, UNTIL_COUNTED } from "../src/exports/document.ts";
import { toXlsx } from "../src/exports/xlsx.ts";
import { putInBox } from "./money.ts";
import { createWorld, type Person, type World } from "./world.ts";

/**
 * كل ما يُعرض له ملف. المسار الجديد لا يمر من هنا حتى يُكتب ملفه، أو سبب خلوه منه.
 */
const FILES: Record<string, string> = {
  "/api/merchants/{id}/team": "merchant-team",
  "/api/phone-clashes": "phone-clashes",
  "/api/agreements": "agreements",
  "/api/agreements/{id}": "agreement",
  "/api/areas": "areas",
  "/api/audit": "audit",
  "/api/branches": "branches",
  "/api/branches/{id}/couriers": "overview",
  "/api/branches/{id}/closing": "branch-closing",
  "/api/branches/{id}/closing-items": "branch-closing",
  "/api/fee-shares": "fee-shares",
  "/api/merchants": "merchants",
  "/api/merchant-places": "merchant-places",
  "/api/merchants/{id}": "merchant",
  "/api/merchants/{id}/activity": "merchant",
  "/api/overview": "overview",
  "/api/overview/branches": "branches",
  "/api/price-floors": "price-floors",
  "/api/floor-requests": "floor-requests",
  "/api/store-work": "store-work",
  "/api/prices": "prices",
  "/api/price-requests": "price-requests",
  "/api/regions": "regions",
  "/api/openings/{id}/rows": "opening-rows",
  "/api/merchant-approvals": "merchant-approvals",
  "/api/opening-statements": "opening-statements",
  "/api/opening-moves": "opening-moves",
  "/api/roles": "roles",
  "/api/shipments": "shipments",
  "/api/shipments/{number}": "shipment",
  "/api/shipment-uploads": "shipment-uploads",
  "/api/shipment-uploads/{id}": "shipment-upload",
  "/api/shipment-uploads/{id}/lines": "shipment-upload",
  "/api/stations": "stations",
  "/api/users": "users",
  "/api/covers": "covers",
  "/api/work-rules": "work-rules",
  "/api/reasons": "reasons",
  "/api/trips": "trips",
  "/api/branch-routes": "branch-routes",
  "/api/reports/transport": "report-transport",
  "/api/trips/{id}": "trip",
  "/api/bags": "bags",
  "/api/cases": "cases",
  "/api/cases/{id}": "case",
  "/api/compensations": "compensations",
  "/api/company-goods": "company-goods",
  "/api/company-goods/{id}": "goods-file",
  "/api/follow-ups": "follow-ups",
  "/api/follow-up-board": "follow-up-board",
  "/api/changes": "changes",
  "/api/charges": "charges",
  "/api/charges/{id}": "charge",
  "/api/my-charges": "charge",
  "/api/shipments/{number}/changes": "shipment",
  "/api/tickets": "tickets",
  "/api/tickets/{id}": "ticket",
  "/api/cash-desk": "cash-desk",
  "/api/expenses/sums": "expenses",
  "/api/cash-closings": "cash-closings",
  "/api/cash-closings/{id}": "cash-closing",
  "/api/merchants/{id}/balance": "merchant-money",
  "/api/merchants/{id}/dues": "merchant-money",
  "/api/payable-merchants": "payable-merchants",
  "/api/payouts": "payouts",
  "/api/payouts/{id}": "payout",
  "/api/ledger-checks": "ledger-checks",
  "/api/official-fees": "official-fees",
  "/api/cash-line": "cash-line",
  "/api/early-pays": "early-pays",
  "/api/advances": "advances",
  "/api/advances/{id}": "advance",
  "/api/cash-transfers": "cash-transfers",
  "/api/remit-branches": "remit-branches",
  "/api/cash-transfers/{id}": "cash-transfer",
  "/api/box-checks": "box-checks",
  "/api/box-moves": "box-moves",
  "/api/box-flags": "box-flags",
  "/api/branch-days": "branch-days",
  "/api/expenses": "expenses",
  "/api/couriers": "couriers",
  "/api/courier-leaves": "couriers",
  "/api/couriers/{courierId}/day": "courier-day",
  "/api/courier-app/day": "courier-day",
  "/api/courier-app/days": "my-days",
  "/api/dispatch": "dispatch",
  "/api/dispatch/areas": "area-couriers",
  "/api/manifests": "manifests",
  "/api/manifests/{id}": "manifest",
  "/api/courier-app/manifests/{id}": "my-manifest",
  "/api/pickups": "pickups",
  "/api/handovers": "handovers",
  "/api/handovers/{id}": "handover",
  "/api/returns": "returns",
  "/api/return-counts": "returns",
  "/api/return-groups": "returns",
  "/api/reports/map": "report-map",
  "/api/reports/daily": "report-daily",
  "/api/reports/stages": "report-stages",
  "/api/reports/profits": "report-profits",
  "/api/reports/profits/lines": "report-profits-lines",
  "/api/reports/position": "report-position",
  "/api/reports/position/accounts": "report-position-accounts",
  "/api/reports/settlements": "report-settlements",
  "/api/reports/settlements/statement": "report-settlements-statement",
  "/api/boxes/{id}/statement": "box-statement",
  "/api/reports/outcomes": "report-outcomes",
  "/api/reports/stuck": "report-stuck",
  "/api/reports/entered": "report-entered",
  "/api/reports/repeated": "report-repeated",
  "/api/reports/merchants": "report-merchants",
  "/api/reports/couriers": "report-couriers",
  "/api/reports/pickups": "report-pickups",
  "/api/reports/staff": "report-staff",
  "/api/reports/calls": "report-calls",
  "/api/scans": "scans",
  "/api/scan-refusals": "scan-refusals",
  "/api/scan-sessions": "scan-sessions",
  "/api/scan-sessions/{id}": "scan-session",
  "/api/scan-sessions/{id}/waiting": "scan-session",
  "/api/branch-alerts": "branch-alerts",
  "/api/downloads": "downloads",
  "/api/merchants/{id}/partner/merchants": "partner-merchants",
  "/api/merchants/{id}/partner/commissions": "partner-commissions",
  "/api/announcements": "announcements",
  "/api/messages": "phone-messages",
  "/api/messages/templates": "message-templates",
  "/api/messages/stops": "message-stops",
  "/api/carriers": "carriers",
  "/api/carriers/{id}": "carrier",
  "/api/carriers/{id}/lines": "carrier-lines",
  "/api/carriers/{id}/parcels": "carrier-parcels",
  "/api/carriers/{id}/settlements": "carrier-settlements",
  "/api/carriers/{id}/reconciliations": "carrier-reconciliations",
  "/api/carrier-reconciliations/{id}": "carrier-reconciliation",
  "/api/carrier-reconciliations/{id}/rows": "carrier-reconciliation",
  "/api/carrier-batches/{id}": "carrier-batch",
};
/** ملفات تطبيق التاجر بجلسة أخرى، فيجربها اختبار قسمها */
const MEMBER_FILES: Record<string, string> = {
  "/api/merchant-app/team": "my-team",
  "/api/merchant-app/team-log": "my-team-log",
  "/api/merchant-app/shipments": "my-shipments",
  "/api/merchant-app/shipments/{number}": "my-shipment",
  "/api/merchant-app/prices": "my-prices",
  "/api/merchant-app/customer-list": "my-customers",
  "/api/merchant-app/report": "my-report",
  "/api/merchant-app/goods": "my-goods",
  "/api/merchant-app/shipment-uploads/{id}": "my-upload",
  "/api/merchant-app/shipment-uploads/{id}/lines": "my-upload",
  "/api/merchant-app/handovers/{id}": "my-handover",
  "/api/merchant-app/money": "my-money",
  "/api/merchant-app/dues": "my-money",
  "/api/merchant-app/payouts": "my-payouts",
  "/api/merchant-app/payouts/{id}": "my-payout",
  "/api/merchant-app/partner": "my-commission",
  "/api/merchant-app/partner/merchants": "partner-shops",
  "/api/merchant-app/partner/merchants/{id}/shipments": "partner-shop-shipments",
  "/api/merchant-app/partner/merchants/{id}/dues": "partner-shop-money",
  "/api/merchant-app/tickets": "my-tickets",
  "/api/merchant-app/tickets/{id}": "my-ticket",
  "/api/merchant-app/compensations": "my-compensations",
  "/api/merchant-app/compensations/{id}": "my-compensation",
};
/** وملفات بوابة شركات التوصيل */
const CARRIER_FILES: Record<string, string> = {
  "/api/carrier-app/parcels": "portal-parcels",
  "/api/carrier-app/lines": "portal-lines",
  "/api/carrier-app/reconciliations": "portal-reconciliations",
  "/api/carrier-app/reconciliations/{id}": "portal-reconciliation",
  "/api/carrier-app/reconciliations/{id}/rows": "portal-reconciliation",
};
const WITHOUT_FILE: Record<string, string> = {
  "/api/dispatch/available": "خيارات المندوب المتاح عند الإسناد، ونتيجة التوزيع في ملف dispatch",
  "/api/pickups/options": "خيارات نموذج الاستلام حسب الفرع واليوم، والطلبات نفسها في ملف pickups",
  "/api/carrier-app/auth": "من أين يأتي الرمز، قبل الدخول",
  "/api/carrier-app/me": "حساب المستخدم نفسه",
  "/api/carrier-app/home": "أعداد ما ينتظر الآن، وكل عدد يفتح قائمته ولها ملفها",
  "/api/carrier-app/parcels/{number}": "شحنة واحدة أمام من يعمل عليها، وكلها في ملف portal-parcels",
  "/api/carrier-app/account": "مجموع اللحظة، وبنوده في ملف portal-lines",
  "/api/carrier-app/settlements": "سطر لكل تسوية، وبنود كل واحدة في ملف portal-lines برقمها",
  "/api/carrier-app/users": "من يدخل البوابة في شاشة واحدة، وتغييراتهم في سجل النشاط",
  "/api/carriers/{id}/users": "من يدخل بوابة شركة واحدة، وتغييراتهم في ملف سجل النشاط",
  "/api/merchant-app/notices/unread": "عدد على الجرس",
  "/api/merchant-app/partner/merchants/{id}":
    "أرقام فوق شاشة تاجر الشريك، وتفاصيلها في partner-shop-shipments وpartner-shop-money",
  "/api/merchant-app/partner/merchants/{id}/shipments/{number}":
    "يفتحها ليجيب تاجره الآن، والقائمة كلها في partner-shop-shipments",
  "/api/courier-app/notices/unread": "عدد على الجرس",
  "/api/merchant-app/notices": "تنبيهات تُحذف بعد شهرين، وما يدل عليه كل منها في ملفه",
  "/api/courier-app/notices": "تنبيهات تُحذف بعد شهرين، وما تدل عليه في يومه وكشوفه",
  "/api/merchants/{id}/merge": "ما سيتغير قبل ضم حسابين، ويُكتب في السجل بعد الضم",
  "/api/shipments/entries/receipt":
    "استعلام للتحقق من رقم الوصل يعيد رقم الشحنة وحده، وبياناتها في ملف shipment",
  "/api/shipments/entries":
    "كم أدخل بيده اليوم وآخرها. والشحنات نفسها في ملف القائمة بفلتر «أدخلتها أنا»",
  "/api/shipments/asked": "ما يُسأل عنه من يضيف شحنة الآن، والأرقام نفسها في ملف work-rules",
  "/api/merchant-app/blank-labels":
    "آخر دفعات المُصدِر لاختيار ما يعيد طباعته، ولكل دفعة ملف الملصقات المتبقية",
  "/api/merchant-app/tickets/attention":
    "عدد ما ينتظر جوابه وأقدم ثلاثة طلبات، وكل التذاكر في ملف my-tickets",
  "/api/merchant-app/blank-labels/{requestId}":
    "ملف طباعة الدفعة نفسه، تصدر منه الملصقات غير المستعملة فقط",
  "/api/merchant-app/shipments/{number}/help":
    "خيارات البلاغ الآن وآخر طلبات هذه الشحنة، والطلبات في ملف my-tickets",
  "/api/merchant-app/presets": "إعدادات لإدخال طلب جديد، وتظهر القناة المستعملة في ملف الطلبات",
  "/api/merchant-app/goods-asked": "ما يُسأل عنه التاجر وهو يضيف شحنة، وليس قائمة",
  "/api/courier-app/reasons": "ما يختار منه المندوب في هاتفه، والقائمة نفسها في ملف reasons",
  "/api/courier-app/team": "من يعمل تحته الآن وما مع كل منهم، وما سلّموه في ملفه my-days",
  "/api/courier-app/manifests": "كشوف المندوب نفسه، وكل كشف ينزل وحده في ملف my-manifest",
  "/api/carrier-work": "عدد ما ينتظر كل شركة على رف المخزن الآن",
  "/api/carriers/{id}/work": "ما أمام عامل المخزن الآن، وقائمته نفسها في ملف carrier-batch",
  "/api/carriers/{id}/statuses": "معاني الحالات إعداد في شاشة واحدة، وتغييرها في سجل النشاط",
  "/api/assistant/settings": "حد وقائمتان في شاشة واحدة، وتغييرها في ملف سجل النشاط",
  "/api/assistant/reviews": "عينة تُراجع على الشاشة، وفيها كلام ناس لا يخرج في ملف",
  "/api/tickets/{id}/reading": "رأي المساعد في تذكرة واحدة، وما أُرسل منه في ملف تذكرتها",
  "/api/merchant-app/assistant/tickets/{id}": "بطاقة تغيير واحدة داخل طلبه، وتظهر في ملف طلباته",
  "/api/merchant-app/assistant": "محادثته هو، وما نتج عنها في ملف شحناته وطلباته",
  "/api/customer-card/settings": "تسعة أرقام في شاشة واحدة، وتغييرها في ملف سجل النشاط",
  "/api/merchants/{id}/customer-card": "حال البطاقة عند تاجر في سطرين",
  "/api/tickets/{id}/customer-card": "حال زبون واحد، وما طلبه في ملف تذكرته",
  "/api/merchant-app/customers":
    "نسخة في ذاكرة التطبيق إذا انقطع الإنترنت، والشحنات نفسها في my-shipments",
  "/api/device-requests": "تنتظر المدير والمندوب أمامه، وما تقرر في ملف سجل النشاط",
  "/api/areas/template": "قالب فارغ يُملأ ويُرفع",
  "/api/prices/template": "قالب فارغ يُملأ ويُرفع",
  "/api/auth/device": "حال هاتف المندوب قبل أن يدخل",
  "/api/branches/{id}/needs": "ما ينقص فرعاً واحداً قبل أن يبدأ، ويفرغ ببدايته",
  "/api/merchants/{id}/activation": "جزء من صفحة التاجر، وما ينتظرنا في ملف merchant-approvals",
  "/api/activations/{id}/paper": "ملف PDF بنفسه",
  "/api/merchant-app/stores": "أسماء متاجره في شاشة واحدة، وتغييراتها في ملف سجل فريقه",
  "/api/merchant-app/activation": "حال تفعيله الآن في سطرين، ويزول بالموافقة",
  "/api/merchant-app/auth": "من أين يأتي الرمز، قبل الدخول",
  "/api/old-cash": "من عنده نقد قديم لم يُضم بعد، ويزول بعد أول إقفال. ومبلغه في ملف cash-line",
  "/api/pickup-checks": "تنتظر المدير دقائق والمندوب واقف، ثم تبقى في صفحة الشحنة",
  "/api/courier-reports": "تنتظر رداً الآن وتزول به، وكل بلاغ في سجل قضيته في ملف case",
  "/api/shipments/{number}/pickup-checks": "جزء من صفحة الشحنة، وفيه صورة",
  "/api/merchant-app/handover-work": "ما ينتظر الموظف الآن، ويتغير كل دقيقة",
  "/api/merchant-app/ready-parcels": "ما يعدّه بكاميرته الآن، وملف الشحنات فيه الجديدة كلها",
  "/api/merchant-app/handovers": "كل كشف ينزل من صفحته سنداً",
  "/api/merchant-app/help": "ما ينتظر جوابه الآن، والتعويضات كلها في ملف my-compensations",
  "/api/merchant-app/late-shipments":
    "تنتظر قرار صاحب الحساب وتزول به، وما أُنشئ منها في ملف الشحنات",
  "/api/merchants/{id}/partner":
    "اتفاق شريك واحد، وتغييراته في سجل التدقيق، وتجاره في ملف partner-merchants",
  "/api/announcements/waiting": "ما ينتظر قراره الآن، وكلها في ملف announcements",
  "/api/messages/state": "هل تعمل الرسائل، وعددها هذا الشهر. والرسائل نفسها في ملف phone-messages",
  "/api/merchant-app/phone-messages": "مفتاح واحد في حساب صاحبه: يريد رسائلنا أم لا",
  "/api/partner-commissions/waiting": "ما ينتظر قراره الآن، وكلها في ملف partner-commissions",
  "/api/merchants/{id}/keys": "عشرة أسطر على الأكثر، وتغييراتها في سجل التدقيق",
  "/api/merchant-app/shipment-uploads": "ملفات أيام قليلة، وكل واحد تنزل نتيجته من صفحته",
  "/api/merchant-app/shipment-uploads/template": "هو ملف",
  "/api/shipment-uploads/template": "هو ملف",
  "/api/track/{token}": "صفحة الزبون، وملفه إيصال التسليم من /api/track/{token}/receipt",
  "/api/merchant-app/keys": "عشرة أسطر على الأكثر، وتغييراتها في سجل الفريق",
  "/api/merchant-app/keys/{id}/intake": "إعداد المفتاح نفسه، وطلبات تُصحح في نظام صاحبها",
  "/api/merchant-app/keys/{id}/webhook": "إعداد المفتاح نفسه وحالة وصله الآن",
  "/api/merchant-app/keys/{id}/log": "آخر ما أُرسل واستُلم ليصلح المبرمج نظامه، ويُحذف بعد أيام",
  "/api/merchant-app/me": "حساب المستخدم نفسه",
  "/api/merchant-app/new-devices": "أجهزة تنتظر «نعم، أنا»، وتختفي بعد القرار أو بعد يوم",
  "/api/merchant-app/payout-offer": "حساب لحظته قبل أن يطلب، والكشف نفسه ينزل بعد طلبه",
  "/api/merchant-app/shipment-counts": "أرقام على أزرار القائمة",
  "/api/merchant-app/areas": "أسماء للاختيار",
  "/api/merchant-app/fees": "أرقام يحملها هاتفه، والأسعار نفسها في ملف my-prices",
  "/api/merchant-app/photos/{id}": "الصورة نفسها ملف",
  "/api/photos/{id}": "الصورة نفسها ملف",
  "/api/merchant-app/amounts": "ما ينتظر رد الموظف الآن، ويزول خلال دقائق",
  "/api/merchant-app/rules": "إعداد التاجر نفسه، وتغييراته في سجل الفريق",
  "/api/shipments/{number}/amounts":
    "خطوات قليلة لشحنة واحدة، والتغيير نفسه في حركاتها في ملف shipment",
  "/api/shipments/{number}/take-back": "سؤال قبل عمل واحد، وما حدث في حركاتها في ملف shipment",
  "/api/shipments/{number}/proof":
    "ما يحتاجه الموظف وهو يساعد المندوب الآن، وكيف ثبت التسليم في حركاتها في ملف shipment",
  "/api/couriers/{courierId}/pay": "إعداد مندوب واحد، وتغييراته في سجل التغييرات",
  "/api/cash-handovers/receivers": "أسماء للاختيار",
  "/api/merchants/{id}/early-pay": "إعداد تاجر واحد واقتراح لحظته، والقائمة في ملف early-pays",
  "/api/merchants/{id}/advance": "سقف لحظته، والسلف نفسها في ملف advances",
  "/api/advance-limit": "رقم واحد للشركة، وتغييراته في سجل التغييرات",
  "/api/early-pay-limit": "رقم واحد للشركة، وتغييراته في سجل التغييرات",
  "/api/follow-ups/mine": "مهمة المستخدم نفسه، وكلها في ملف follow-ups",
  "/api/case-counts": "أرقام على أزرار القائمة",
  "/api/case-people": "أسماء للاختيار",
  "/api/cases/{id}/colleagues": "أسماء للاختيار",
  "/api/tickets/next": "التذكرة التالية للمستخدم نفسه، وكلها في ملف tickets",
  "/api/ticket-counts": "أرقام على أزرار القائمة",
  "/api/tickets/{id}/colleagues": "أسماء للاختيار",
  "/api/urgent-words": "كلمات قليلة، وتغييراتها في سجل التغييرات",
  "/api/openings": "سطر لكل فرع انتقل، وكل خطوة فيه في سجل التدقيق",
  "/api/openings/{id}": "خطوات ليلة واحدة تتغير كل دقيقة، وأسطرها في ملف opening-rows",
  "/api/openings/templates/{kind}": "هو ملف",
  "/api/cases/{id}/opening": "ما يُقرر منه، وكل قرار سطر في ملف opening-moves",
  "/api/openings/{id}/people": "أسماء للاختيار، وملفها في شاشة الفريق",
  "/api/merchant-app/opening": "رقم رصيده وجوابه، وأسطره في ملف my-money بنوع opening",
  "/api/health": "فحص للسيرفر",
  "/api/health/alarms": "لخدمة المراقبة",
  "/api/system/recovery": "مؤشرات لحظية عن النسخ والاستعادة، بلا سجلات أعمال للتنزيل",
  "/api/auth/me": "حساب المستخدم نفسه",
  "/api/auth/work": "ما يختار منه المستخدم أين يعمل الآن. وتغطياته كلها في ملف التغطية المؤقتة",
  "/api/auth/sessions": "أجهزة المستخدم نفسه",
  "/api/auth/security": "أحداث حساب المستخدم نفسه",
  "/api/agreements/counts": "أرقام على أزرار القائمة",
  "/api/price-lists": "أسماء للاختيار، وأسعار كل قائمة في ملف prices",
  "/api/saved-searches": "أسماء على أزرار القائمة لصاحبها، ونتيجة كل بحث ملف الشحنات نفسه",
  "/api/shipments/totals": "عدد ومجموع فوق القائمة، وهما في آخر ملفها",
  "/api/modules": "مفاتيح تشغيل",
  "/api/branch-names": "أسماء للاختيار",
  "/api/labels": "ملصقات للطباعة",
  "/api/labels/waiting": "أرقام ما فُتح ملفه قبل قليل، وكلها في ملف الشحنات بفلتر «بلا ملصق»",
  "/api/opening-labels": "ملصقات للطباعة",
  "/api/openings/{id}/papers": "ملف PDF بنفسه",
  "/api/opening-statements/{id}/paper": "ملف PDF بنفسه",
  "/api/merchant-app/labels": "ملصقات للطباعة",
  "/api/merchant-app/labels/waiting": "أرقام ما فُتح ملفه قبل قليل",
  "/api/payout-counts": "أرقام على أزرار القائمة",
  "/api/remit-plan": "رقم قبل التوريد، وكيف حُسب يُكتب في وصل النقل cash-transfer",
  "/api/export-files": "ملفات المستخدم نفسه، وكلها في سجل التنزيلات",
  "/api/export-files/{id}/content": "هو الملف نفسه",
  "/api/export-requests": "طلبات تنتظر قراراً، وتبقى في سجل التنزيلات",
  "/api/box-witness": "ما ينتظر شهادة المستخدم الآن، وكل جرد في ملف box-checks",
  "/api/boxes": "أسماء يُختار منها صندوق، وكشف كل واحد في box-statement",
  "/api/branch-day": "حال اللحظة قبل الإقفال، وما أُقفل في ملف branch-days",
};

let w: World;
let admin: string;
let najaf: string;
let najafManager: Person;
let courier: string;
let courierPerson: Person;
let merchant: Merchant;
let shipment: Shipment;

const ok = async (cookie: string, method: string, url: string, body?: object) => {
  const res = await w.call(cookie, method, url, body);
  if (res.statusCode >= 300) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body}`);
  return res.json();
};
const download = (cookie: string, name: string, query = "", format = "xlsx") =>
  w.call(cookie, "GET", `/api/exports/${name}?format=${format}${query}`);
const rowsOf = async (cookie: string, name: string, query = "") => {
  const res = await download(cookie, name, query);
  if (res.statusCode !== 200) throw new Error(`${name}: ${res.statusCode} ${res.body}`);
  return (await readXlsx(res.rawPayload)).map(({ data }) => data);
};

/** إقفال ودفعة جاهزان، بلا إعادة رحلة المال التي تختبرها وحداتها */
const openClosing = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(cashClosings)
      .values({
        courierId: courierPerson.id,
        courierName: "مندوب",
        branchId: w.najaf.id,
        cashierId: najafManager.id,
        cashierName: "محاسب",
        owed: 50_000,
        shipments: 1,
        commission: 2000,
      })
      .returning();
    return row?.id;
  });
const openPayout = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(payouts)
      .values({
        merchantId: merchant.id,
        merchantName: merchant.name,
        branchId: w.najaf.id,
        status: "reviewed",
        method: "at_branch",
        amount: 45_000,
        lineCount: 1,
        dueAt: new Date(),
        preparedBy: najafManager.id,
        preparedByName: "محاسب",
      })
      .returning();
    return row?.id;
  });
const openTransfer = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(cashTransfers)
      .values({ kind: "remit", branchId: w.najaf.id, status: "approved" })
      .returning();
    return row?.id;
  });

const openOpening = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(openings)
      .values({ branchId: w.najaf.id, startedBy: najafManager.id })
      .returning();
    if (!row) throw new Error("no opening");
    await tx.insert(openingFiles).values({
      ...{ openingId: row.id, kind: "shipments", name: "ملف.xlsx" },
      ...{ uploadedBy: najafManager.id, uploadedByName: "مدير" },
    });
    return row.id;
  });

async function openBox() {
  await putInBox(w, najafManager.id, w.najaf.id, 5_000);
  const { rows } = await w.owner.query<{ id: number }>(
    "select id from accounts where kind = 'cash_box' and user_id = $1",
    [najafManager.id],
  );
  return rows[0]?.id;
}
async function openCarrier() {
  await ok(admin, "PUT", "/api/modules/carriers/switch", {
    ...{ enabled: true, branchId: null, isReady: true },
  });
  const { id } = await ok(admin, "POST", "/api/carriers", {
    ...{ name: "شركة توصيل", phone: "07801110009", branchId: w.najaf.id, link: "manual" },
  });
  const by = { openedBy: najafManager.id, openedByName: "مخزن" };
  const [batch] = await w.db.asSystem((tx) =>
    tx
      .insert(carrierBatches)
      .values({ carrierId: id, branchId: w.najaf.id, ...by })
      .returning(),
  );
  const file = "رقم الوصل,الحالة,المبلغ\n1,واصل,5000";
  const query = `from=today-6&to=today&name=x.csv&requestId=${randomUUID()}`;
  const { json } = await w.app.inject({
    ...{ method: "POST", url: `/api/carriers/${id}/reconciliations?${query}`, payload: file },
    ...{
      cookies: { dahab_session: admin },
      headers: { "content-type": "application/octet-stream" },
    },
  });
  return { id, batchId: batch?.id, reconciliationId: json().id };
}

const openHandover = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(handovers)
      .values({
        kind: "return",
        merchantId: merchant.id,
        branchId: w.najaf.id,
        openedBy: najafManager.id,
        openedByName: "مخزن",
      })
      .returning();
    return row?.id;
  });

const openUpload = async () => {
  const rows =
    "الهاتف,المحافظة,العنوان,المبلغ\n07701234567,النجف,حي السلام,45000\n077,النجف,حي,1000";
  const res = await w.app.inject({
    method: "POST",
    url: `/api/shipment-uploads?name=x.csv&merchantId=${merchant.id}`,
    payload: Buffer.from(rows),
    cookies: { dahab_session: najaf },
    headers: { "content-type": "application/octet-stream" },
  });
  return res.json().id;
};

/** كشف توزيع خرج به المندوب، فيه شحنة واحدة */
const openManifest = () =>
  w.db.asSystem(async (tx) => {
    const by = { courierId: courierPerson.id, courierName: "مندوب", branchId: w.najaf.id };
    const [row] = await tx
      .insert(courierManifests)
      .values({ ...by, day: "2026-01-01", leftAt: new Date() })
      .returning();
    const [parcel] = await tx.select({ id: shipments.id }).from(shipments).limit(1);
    if (!row || !parcel) throw new Error("no manifest");
    await tx.insert(manifestItems).values({ manifestId: row.id, shipmentId: parcel.id });
    return row.id;
  });

const openCharge = (caseId: number) =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(charges)
      .values({
        caseId,
        userId: courierPerson.id,
        userName: "مندوب",
        branchId: w.najaf.id,
        isPrivate: false,
        ground: "gross_negligence",
        reason: "ترك الحقيبة مفتوحة",
        value: 10_000,
        decideBy: new Date(),
        openedBy: najafManager.id,
        openedByName: "مدير",
      })
      .returning();
    return row?.id;
  });

const openGoods = (caseId: number) =>
  w.db.asSystem(async (tx) => {
    const [about] = await tx.select().from(cases).where(eq(cases.id, caseId));
    const [row] = await tx
      .insert(companyGoods)
      .values({
        ...{
          kind: "leftover",
          status: "stored",
          caseId,
          cost: 45_000,
          shipmentId: about?.shipmentId ?? 0,
        },
        ...{ merchantId: merchant.id, merchantName: merchant.name, branchId: w.najaf.id },
        ...{ heldAtId: w.najaf.id, storedAt: new Date() },
      })
      .returning();
    return row?.id;
  });

const openAdvance = () =>
  w.db.asSystem(async (tx) => {
    const [row] = await tx
      .insert(advances)
      .values({
        merchantId: merchant.id,
        merchantName: merchant.name,
        branchId: w.najaf.id,
        amount: 100_000,
        requestedBy: najafManager.id,
        requestedByName: "مدير",
        requestNote: "تاجر قديم",
      })
      .returning();
    return row?.id;
  });

const openCase = async () =>
  (
    await ok(najaf, "POST", "/api/cases", {
      kind: "incomplete_data",
      number: shipment.number,
      courierId: null,
      merchantId: null,
      branchId: null,
      value: 0,
      note: "ما حدث",
    })
  ).id;

const newShipment = (over: object = {}) => ({
  requestId: crypto.randomUUID(),
  merchantId: merchant.id,
  storeId: null,
  areaId: null,
  governorate: "basra",
  recipientName: "=HYPERLINK(1)",
  recipientPhone: "07701234567",
  recipientPhone2: null,
  address: "قرب الجسر",
  codAmount: 45_000,
  declaredValue: null,
  pieces: 1,
  description: null,
  notes: null,
  reference: null,
  allowOpen: false,
  ...over,
});

beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  najafManager = await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id });
  najaf = await w.signIn(najafManager);
  courierPerson = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
  courier = await w.signIn(courierPerson);
  const add = (name: string, phone: string, branchId: number) =>
    ok(admin, "POST", "/api/merchants", {
      name,
      phone,
      branchId,
      address: null,
      goodsType: null,
      allowOpen: false,
    });
  const { id } = await add("متجر ليان", "07801110001", w.najaf.id);
  await add("متجر الحدباء", "07801110002", w.mosul.id);
  merchant = await ok(admin, "GET", `/api/merchants/${id}`);
  await ok(admin, "POST", "/api/areas", {
    governorate: "basra",
    name: "العشار",
    isCenter: true,
    branchId: w.basra.id,
  });
  await ok(admin, "POST", "/api/prices", {
    priceListId: null,
    originBranchId: null,
    governorate: "basra",
    isCenter: true,
    fee: 5000,
    effectiveFrom: null,
  });
  for (let i = 0; i < 60; i++) shipment = await ok(admin, "POST", "/api/shipments", newShipment());
});
afterAll(() => w.close());

describe("لكل مكان ملفاه", () => {
  test("كل مسار قراءة له ملف، أو سبب مكتوب لخلوه منه", async () => {
    const { paths } = (await w.call(null, "GET", "/api/openapi.json")).json() as {
      paths: Record<string, object>;
    };
    // `/v1` تقرؤه أنظمة التجار لا الناس، وصاحب النظام يرى البيانات نفسها في تطبيقه وينزّلها منه
    const read = Object.keys(paths).filter(
      (path) => "get" in (paths[path] ?? {}) && !path.startsWith("/v1/"),
    );
    const exported = read.filter((path) => path.startsWith("/api/exports/"));
    const shown = read.filter((path) => !exported.includes(path));
    const files = { ...FILES, ...MEMBER_FILES, ...CARRIER_FILES };
    expect(shown.filter((path) => !(path in files) && !(path in WITHOUT_FILE))).toEqual([]);
    for (const name of Object.values(files)) expect(exported).toContain(`/api/exports/${name}`);
  });

  // تبني ملفين لكل مكان في النظام، فمدتها تزيد معها، وتطول أضعافاً على جهاز يعمل عليه غيرها
  test("كلها تخرج Excel وPDF", async () => {
    const caseId = await openCase();
    const queries: Record<string, string> = {
      case: `&id=${caseId}`,
      compensations: "&view=waiting",
      "company-goods": "&view=stored",
      "goods-file": `&id=${await openGoods(caseId)}`,
      shipment: `&number=${shipment.number}`,
      merchant: `&id=${merchant.id}`,
      "merchant-prices": `&id=${merchant.id}`,
      "merchant-team": `&id=${merchant.id}`,
      "shipment-upload": `&id=${await openUpload()}`,
    };
    const agreement = await ok(najaf, "POST", "/api/agreements", {
      merchantId: merchant.id,
      storeId: null,
      startsAt: null,
      endsAt: null,
      returnFee: null,
      reason: "شحنات كثيرة",
      rates: [{ originBranchId: null, areaId: null, governorate: null, isCenter: null, fee: 4000 }],
    });
    queries.agreement = `&id=${agreement.id}`;
    queries.charges = "&view=deciding";
    queries.charge = `&id=${await openCharge(caseId)}`;
    queries["early-pays"] = "&view=active";
    queries.advances = "&view=requested";
    queries.advance = `&id=${await openAdvance()}`;
    const branchId = w.najaf.id;
    const trip = await ok(najaf, "POST", "/api/trips", {
      fromBranchId: branchId,
      toBranchId: w.basra.id,
      driverId: courierPerson.id,
      vehicle: null,
      expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
      isRelay: false,
    });
    const session = await ok(najaf, "POST", "/api/scan-sessions", {
      kind: "load",
      branchId,
      tripId: trip.id,
    });
    const ticket = await ok(admin, "POST", "/api/tickets", {
      requestId: randomUUID(),
      asker: "customer",
      topic: "where_is",
      priority: null,
      number: shipment.number,
      merchantId: null,
      name: null,
      phone: null,
      aboutId: null,
      text: "أين طلبي",
    });
    queries.ticket = `&id=${ticket.id}`;
    queries.trip = `&id=${trip.id}`;
    queries["scan-session"] = `&id=${session.id}`;
    queries["courier-day"] = `&courierId=${courierPerson.id}`;
    queries.couriers = `&branchId=${branchId}`;
    queries["branch-alerts"] = `&branchId=${branchId}`;
    queries["store-work"] = `&branchId=${branchId}`;
    queries.returns = `&branchId=${branchId}&list=in_store`;
    queries.scans = `&branchId=${branchId}&from=today&to=today`;
    queries["scan-refusals"] = `&branchId=${branchId}&from=today&to=today`;
    queries.dispatch = `&branchId=${branchId}&day=2099-01-01`;
    queries["cash-desk"] = `&branchId=${branchId}`;
    queries["branch-closing"] = `&branchId=${branchId}`;
    queries["payable-merchants"] = `&branchId=${branchId}`;
    queries["partner-merchants"] = `&id=${merchant.id}`;
    queries["partner-commissions"] = `&id=${merchant.id}`;
    queries["merchant-money"] = `&id=${merchant.id}`;
    const carrier = await openCarrier();
    for (const name of ["carrier", "carrier-lines", "carrier-parcels", "carrier-settlements"]) {
      queries[name] = `&id=${carrier.id}`;
    }
    queries["carrier-batch"] = `&id=${carrier.batchId}`;
    queries["carrier-reconciliations"] = `&id=${carrier.id}`;
    queries["carrier-statement"] = `&id=${carrier.id}&from=today-6&to=today`;
    queries["carrier-reconciliation"] = `&id=${carrier.reconciliationId}`;
    const closingId = await openClosing();
    await w.owner.query(
      `insert into cash_counts (closing_id, position, notes, total, counted_by, counted_by_name)
       values ($1, 1, '{"1000": 40}', 40000, $2, 'محاسب')`,
      [closingId, najafManager.id],
    );
    queries["cash-closing"] = `&id=${closingId}`;
    queries.payout = `&id=${await openPayout()}`;
    const openingId = await openOpening();
    queries["opening-rows"] = `&kind=shipments&id=${openingId}`;
    queries["opening-statements"] = `&openingId=${openingId}`;
    queries["cash-transfer"] = `&id=${await openTransfer()}`;
    queries.handover = `&id=${await openHandover()}`;
    queries["area-couriers"] = `&branchId=${branchId}`;
    queries.manifest = `&id=${await openManifest()}`;
    queries["my-manifest"] = queries.manifest;
    queries["box-moves"] = `&branchId=${branchId}`;
    queries["report-profits-lines"] = `&branchId=${branchId}`;
    queries["report-position-accounts"] = "&item=openings";
    queries["report-settlements-statement"] = `&branchId=${branchId}`;
    queries["box-statement"] = `&id=${await openBox()}`;
    const hisApp = await w.signIn(courierPerson);
    /** كشف المندوب له وحده، والقائمة لمن في المخزن */
    const readers: Record<string, string> = {
      "my-days": hisApp,
      "my-manifest": hisApp,
      "carrier-batch": najaf,
    };
    for (const name of [...new Set(Object.values(FILES)), "merchant-prices", "carrier-statement"]) {
      const reader = readers[name] ?? admin;
      const pdf = await download(reader, name, queries[name], "pdf");
      expect([name, pdf.statusCode]).toEqual([name, 200]);
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
      expect((await rowsOf(reader, name, queries[name])).length).toBeGreaterThan(1);
    }
  }, 600_000);
});

describe("الملف هو ما في الشاشة", () => {
  test("كل الصفحات لا المعروضة فقط، والمبلغ رقم، والتاريخ تاريخ، والنص الشبيه بمعادلة نص", async () => {
    const [list, about] = await rowsOf(najaf, "shipments", "&status=new");
    const [head, first] = list ?? [];
    expect(list).toHaveLength(61);
    const value = (label: string) => first?.[head?.indexOf(label) ?? -1];
    expect(value("رقم الشحنة")).toBe(shipment.number);
    expect(value("المبلغ (د.ع)")).toBe(45_000);
    expect(value("أُضيفت")).toBeInstanceOf(Date);
    expect(value("الزبون")).toBe("=HYPERLINK(1)");
    expect(about).toContainEqual(["النطاق", "النجف"]);
    expect(about).toContainEqual(["الحالة", "جديدة"]);
    expect(about).toContainEqual(["مجموع المبلغ (د.ع)", 60 * 45_000]);
  });

  test("الأعمدة التي اختارها بترتيبها، وبعد رقم الشحنة واسم زبونها", async () => {
    const [list] = await rowsOf(najaf, "shipments", "&status=new&columns=net,turn,amount");
    expect(list?.[0]).toEqual([
      "رقم الشحنة",
      "الزبون",
      "للتاجر (د.ع)",
      "الدور على",
      "المبلغ (د.ع)",
    ]);
    expect(list?.[1]?.slice(2)).toEqual(["بلا منطقة", "النجف، يحدد منطقتها", 45_000]);
    expect((await download(najaf, "shipments", "&columns=salary")).statusCode).toBe(422);
  });

  test("كل شرط في رأس الملف باسمه، والفرع باسمه لا برقمه", async () => {
    const query = `&fromBranchId=${w.najaf.id}&createdFrom=today&createdTo=today&idleDays=2`;
    const about = (await rowsOf(najaf, "shipments", query)).at(-1);
    expect(about).toContainEqual(["خرجت من فرع", "النجف"]);
    expect(about).toContainEqual(["أُضيفت من", formatDate(new Date().toISOString())]);
    expect(about).toContainEqual(["بلا حركة منذ", "يومين"]);
  });

  test("مجموع فيه مبلغ مخفي يُكتب أنه مخفي، لا صفراً", () => {
    const columns = [{ label: "المبلغ", value: (n: Cell) => n, total: true }];
    expect(sheet("الشحنات", columns, [5, UNTIL_COUNTED]).totals).toEqual([UNTIL_COUNTED]);
    expect(sheet("الشحنات", columns, [5, null]).totals).toEqual([5]);
  });

  test("هاتف الزبون مخفي في القائمة وفي ملف الشحنة", async () => {
    const files = [
      await rowsOf(admin, "shipments"),
      await rowsOf(admin, "shipment", `&number=${shipment.number}`),
    ];
    for (const file of files) {
      expect(JSON.stringify(file)).toContain("0770•••4567");
      expect(JSON.stringify(file)).not.toContain("07701234567");
    }
  });

  test("كل واحد ضمن نطاقه وصلاحيته، ولو طلب غيره في الرابط", async () => {
    expect((await rowsOf(admin, "merchants"))[0]).toHaveLength(3);
    expect((await rowsOf(najaf, "merchants"))[0]).toHaveLength(2);
    expect((await rowsOf(najaf, "branches", `&branchId=${w.mosul.id}`))[0]).toHaveLength(1);
    expect((await download(najaf, "overview", `&branchId=${w.mosul.id}`)).statusCode).toBe(404);
    expect((await download(courier, "users")).statusCode).toBe(403);
    expect((await w.call(null, "GET", "/api/exports/users?format=pdf")).statusCode).toBe(401);
  });

  test("أسعار التاجر هي ما يدفعه فعلاً", async () => {
    const [prices] = await rowsOf(najaf, "merchant-prices", `&id=${merchant.id}`);
    expect(prices?.slice(1)).toEqual([["البصرة", "العشار", "مركز المحافظة", 5000]]);
  });
});

test("كل تنزيل يُسجل: من، وماذا، وكم سطراً، وبأي فلاتر. وهاتف البحث لا يبقى كاملاً", async () => {
  await rowsOf(najaf, "shipments", "&q=07701234567&status=new");
  const { items } = (await ok(admin, "GET", "/api/audit?group=export")) as { items: AuditEntry[] };
  expect(items[0]).toMatchObject({
    action: "export.downloaded",
    actorName: expect.stringContaining(najafManager.phone),
    entityLabel: "الشحنات",
    branchName: "النجف",
    after: { format: "Excel", rows: 60, filters: "بحث: 0770•••4567، الحالة: جديدة" },
  });
});

test("اسم الملف واضح: المحتوى والفرع واليوم", async () => {
  const { headers } = await download(najaf, "shipments");
  expect(decodeURIComponent(String(headers["content-disposition"]))).toMatch(
    /filename\*=UTF-8''الشحنات-النجف-\d{4}-\d\d-\d\d\.xlsx$/,
  );
});

test("ما زاد على حد الملف يُرفض برسالة، ولا ينزل ناقصاً", async () => {
  await w.owner.query(
    `insert into areas (governorate, name, is_center, branch_id)
     select 'najaf', 'منطقة ' || n, false, $1 from generate_series(1, 2001) n`,
    [w.najaf.id],
  );
  const res = await download(admin, "areas", "", "pdf");
  expect(res.statusCode).toBe(422);
  expect(res.json().message).toContain("نزّلها Excel");
  expect((await rowsOf(admin, "areas", "&governorate=najaf"))[0]).toHaveLength(2002);
});

test("لحظة منتصف الليل تُكتب بيوم بغداد وساعتها", async () => {
  const file = await toXlsx({
    title: "x",
    about: [],
    sheets: [
      sheet(
        "x",
        [{ label: "الوقت", kind: "moment", value: (at: string) => at }],
        ["2026-12-24T21:30:00.000Z"],
      ),
    ],
  });
  const [first] = await readXlsx(file);
  expect(first?.data[1]?.[0]).toEqual(new Date("2026-12-25T00:30:00.000Z"));
});

test("اسم طويل أو مكرر أو فيه علامة لا يقبلها Excel لا يمنع الملف", async () => {
  const long = `عند ${"محمد عبد الحسين الموسوي ".repeat(4)}`.trim();
  const titles = [long, long, "متجر [النور]: الفرع/2", "عن الملف", "'"];
  const file = await toXlsx({
    title: "x",
    about: [],
    sheets: titles.map((title) =>
      sheet(title, [{ label: "الاسم", kind: "text", value: (name: string) => name }], [title]),
    ),
  });
  const read = await readXlsx(file);
  const names = read.map((one) => one.sheet);
  expect(new Set(names).size).toBe(titles.length + 1);
  expect(names.every((name) => name.length <= 31)).toBe(true);
  // الاسم كاملاً داخل الورقة
  expect(read.slice(0, 5).map(({ data }) => data[1]?.[0])).toEqual(titles);
});
