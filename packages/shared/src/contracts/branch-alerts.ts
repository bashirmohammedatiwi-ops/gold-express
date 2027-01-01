/** ما يحتاج انتباه الفرع الآن. يُحسب عند الفتح، ويختفي وحده عندما يُحل */
import { z } from "zod";
import { idText } from "./fields.ts";

export const BRANCH_ALERTS = {
  courier_reports: "مندوب ينتظر ردك الآن",
  new_devices: "هواتف جديدة لمندوبين تنتظر موافقتك",
  day_not_closed: "مندوبون لم ينتهِ يومهم السابق",
  branch_day_open: "يوم سابق للفرع لم ينتهِ",
  cash_over_limit: "نقد الفرع فوق الحد، ورّده",
  late_transfers: "نقد في الطريق لم يُستلم",
  late_payouts: "دفعات خرجت ولم تُؤكد",
  late_trips: "رحلات تأخرت عن موعدها",
  unmatched_trips: "رحلات وصلت ولم تُطابق",
  off_hours: "تسليم خارج الدوام ينتظر توضيحك",
  cash_cases: "قضايا نقد تنتظر قراراً",
  box_flags: "حركات صندوق تنتظر توضيحاً",
  substitute_codes: "سُلّمت اليوم برمز بديل من المتابعة",
  late_photos: "صور تسليم لم تصل من هاتف المندوب",
  missing: "شحنات يجري البحث عنها",
  late_changes: "تغييرات لم يؤكدها المخزن",
  value_checks: "شحنات عالية القيمة تنتظر موافقة المدير",
  late_pickups: "طلبات استلام فات موعدها",
  open_pickups: "طلبات استلام بلا مندوب",
  late_counts: "كشوف لم يؤكدها التاجر منذ يوم",
  stopped_links: "أنظمة تجار توقف ربطها معنا",
  carrier_news: "أخبار من شركات التوصيل لم تُحسم منذ يوم",
  left_partners: "تجار خرجوا من شريك وما زال يستلم مالهم",
  not_accepted: "مندوبون لم يوافقوا على قائمتهم",
  kept_long: "شحنات تقترب مدتها مع المندوب من نهايتها",
  not_returned: "وافق التاجر ولم نعد إلى الزبون",
  not_reached: "شحنات لم يصل إليها المندوب يومين",
  idle: "شحنات واقفة في المخزن",
  no_area: "شحنات في المخزن بلا منطقة",
} as const;
export type BranchAlertKind = keyof typeof BRANCH_ALERTS;
export const BRANCH_ALERT_KINDS = Object.keys(BRANCH_ALERTS) as [
  BranchAlertKind,
  ...BranchAlertKind[],
];

export const branchAlertSchema = z.object({
  kind: z.enum(BRANCH_ALERT_KINDS),
  count: z.number().int(),
  /** عتبة الفرع التي حُسب بها تنبيه الوقوف في المخزن وحده */
  idleHours: z.number().int().min(1).max(720).optional(),
  /** أقدمها، وتُفتح بالضغط: رقم شحنة أو رحلة أو معرف مندوب */
  first: z.array(z.object({ id: z.string(), label: z.string() })),
});
export type BranchAlert = z.infer<typeof branchAlertSchema>;
export const branchAlertsQuery = z.object({ branchId: idText });
