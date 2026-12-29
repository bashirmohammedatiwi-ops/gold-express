/** الشحنة وتاريخها مكتوبين للقارئ */
import { backText, type ComesBack } from "./amounts.ts";
import type { Change } from "./audit-text.ts";
import type { ShipmentEvent, ShipmentSummary } from "./contracts/shipments.ts";
import { CALL_RESULTS, type CallParty, type CallResult } from "./follow-ups.ts";
import { formatDate, formatDateTime, formatNumber } from "./format.ts";
import { GOVERNORATES, type Governorate } from "./governorates.ts";
import { OPERATIONS } from "./operations.ts";
import { reasonShown } from "./reasons.ts";

/** بعهدة من هي الآن */
export function shipmentHolder(
  s: Pick<ShipmentSummary, "holderType" | "holderName" | "currentBranchName">,
): string {
  switch (s.holderType) {
    case "merchant":
      return "عند التاجر";
    case "branch":
      return `مخزن ${s.currentBranchName}`;
    case "customer":
      return "استلمها الزبون";
    case "none":
      return "لا أحد";
    case "carrier":
      return `عند ${s.holderName}`;
    case "courier":
      return s.holderName ?? "مندوب لم يعد في النظام";
  }
}

export function shipmentEventLabel({
  type,
  details,
}: Pick<ShipmentEvent, "type" | "details">): string {
  if (type === "create") return "أُنشئت الشحنة";
  if (type === "split") return `رجعت من الشحنة ${details?.from}`;
  if (type === "edit") return "عُدّلت بياناتها";
  if (type === "call") return callLabel(details);
  if (type === "change") return "تغيير بطلب صاحبها";
  if (type === "change_answer") return "جواب من بيده الشحنة";
  if (type === "approval_code") return "أُعطي المندوب رمز موافقة التاجر بالهاتف";
  if (type === "take_back") {
    return `أرجع الزبون بعد تسليمها ${backText(details?.back as ComesBack)}`;
  }
  if (details?.promised) return "وافق التاجر، ولم نعد إلى الزبون";
  const { label } = OPERATIONS[type];
  const done = details?.offHours ? `${label} خارج الدوام` : label;
  const text = [
    details?.proof ? `${done}، ومعه ${details.proof}` : done,
    details?.back && `استلم المندوب ${backText(details.back as ComesBack)}`,
    details?.feePaid && FEE_PAID,
  ]
    .filter(Boolean)
    .join("، و");
  // سجلها المندوب بلا إنترنت، ووصلت بعد ذلك
  return details?.happenedAt ? `${text}، حدث ${formatDateTime(String(details.happenedAt))}` : text;
}

export const FEE_PAID = "دفع الزبون أجرة التوصيل";

/** «اتصال بالزبون: لم يرد»، ومعه الموعد إذا ثُبّت */
function callLabel(details: ShipmentEvent["details"]): string {
  const { party, result, date, isMerchants } = details as {
    party: CallParty;
    result: CallResult;
    date?: string;
    isMerchants?: boolean;
  };
  const said = `${CALLERS[isMerchants ? "merchant" : "us"][party]}: ${CALL_RESULTS[result].label}`;
  return date ? `${said} ${formatDate(date)}` : said;
}

/** من تكلم مع من. جواب نظام التاجر بلا مكالمة منا */
export const CALLERS = {
  us: { customer: "اتصال بالزبون", merchant: "اتصال بالتاجر" },
  merchant: { customer: "اتصل التاجر بالزبون", merchant: "أجاب التاجر من نظامه" },
} as const satisfies Record<string, Record<CallParty, string>>;

type Values = Record<string, unknown>;

const SHIPMENT_FIELD_LABELS: Record<string, string> = {
  recipientName: "اسم الزبون",
  recipientPhone: "الهاتف",
  recipientPhone2: "الهاتف الثاني",
  governorate: "المحافظة",
  address: "العنوان",
  codAmount: "المبلغ",
  declaredValue: "قيمة البضاعة",
  pieces: "القطع",
  description: "الوصف",
  notes: "الملاحظة",
  allowOpen: "فتح الطرد",
  fee: "الأجرة",
};

function shipmentValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "فارغ";
  if (value === true) return "يُسمح";
  if (value === false) return "لا يُسمح";
  if (typeof value === "number") return formatNumber(value);
  if (field === "governorate") return GOVERNORATES[value as Governorate] ?? String(value);
  return String(value);
}

/** نص السبب لحظة تسجيله، لعدم التسليم وللتأجيل */
export const eventReason = ({
  reason,
  details,
}: Pick<ShipmentEvent, "reason" | "details">): string | null =>
  reasonShown({
    failureReason: reason,
    reasonText: details?.reasonText as string | undefined,
  });

export function shipmentChanges(details: ShipmentEvent["details"]): Change[] {
  const before = details?.before as Values | undefined;
  const after = details?.after as Values | undefined;
  if (!before || !after) return [];
  return Object.keys(after).flatMap((field) => {
    const label = SHIPMENT_FIELD_LABELS[field];
    if (label === undefined) return [];
    return [
      {
        field,
        label,
        before: shipmentValue(field, before[field]),
        after: shipmentValue(field, after[field]),
      },
    ];
  });
}
