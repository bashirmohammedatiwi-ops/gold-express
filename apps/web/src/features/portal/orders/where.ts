/** أين الطلب الآن بجملة واحدة، ومنها يعرف التاجر هل بقي عليه شيء */
import {
  inOrderWords,
  isoDayOf,
  type OwnPlace,
  type OwnShipment,
  type OwnShipmentSummary,
  type OwnStep,
} from "@dahab/shared";
import {
  Bike,
  Building2,
  Check,
  type LucideIcon,
  PackageOpen,
  Store,
  TriangleAlert,
} from "lucide-react";
import type { DotTone } from "@/components/ui";
import { formatDate, formatNumber, namedDay, toDay } from "@/lib/format";

/** الأربعة التي يمر بها كل طلب، بترتيبها. وما خرج منها له مكانه تحتها */
export const PATH = ["yours", "company", "courier", "arrived"] as const satisfies OwnPlace[];

export const PLACE_ICONS: Record<OwnPlace, LucideIcon> = {
  yours: Store,
  company: Building2,
  courier: Bike,
  arrived: Check,
  back: PackageOpen,
  ended: TriangleAlert,
};
export const PLACE_TONES: Record<OwnPlace, DotTone> = {
  yours: "warn",
  company: "brand",
  courier: "brand",
  arrived: "good",
  back: "return",
  ended: "none",
};

type Order = Pick<
  OwnShipmentSummary,
  | "place"
  | "stage"
  | "title"
  | "need"
  | "next"
  | "isPrinted"
  | "isHeldBack"
  | "postponedTo"
  | "courierName"
  | "statusChangedAt"
>;

/** كلامنا كله للتاجر عن طلباته. والشريك يقرأ طلبات غيره، فلا يُقال له «عندك» والطرد ليس عنده */
export type Say = (text: string) => string;
export const asIs: Say = (text) => text;
const HIS: readonly [string, string][] = [
  ["عندك", "عنده"],
  ["إليك", "إليه"],
  ["منك", "منه"],
  ["الصافي لك", "الصافي له"],
  ["يُحسب لك", "يُحسب له"],
  ["في حسابك", "في حسابه"],
  ["عليك", "عليه"],
  ["أبقيته", "أبقاه"],
  ["ولم تطلب", "ولم يطلب"],
  ["تأكيدك", "تأكيده"],
];
export const aboutHim: Say = (text) =>
  HIS.reduce((said, [his, other]) => said.replaceAll(his, other), text);

export function whereIs(order: Order): string {
  const title = inOrderWords(order.title);
  // ما ينتظر جوابه يُقال قبل المكان: «رقم الهاتف خطأ»
  if (order.need) return title;
  if (order.place === "yours") return atYours(order);
  if (order.place === "company") {
    if (order.postponedTo) return `مؤجل إلى ${toDay(order.postponedTo)}`;
    if (order.stage === "taken") return "استلمناه منك، وفي طريقه إلى مخزننا";
    return title === "بين الفروع" ? "في الطريق بين فروعنا" : "في مخزننا، ويخرج مع المندوب";
  }
  if (order.place === "courier") {
    if (order.postponedTo) return `مع المندوب، ومؤجل إلى ${toDay(order.postponedTo)}`;
    if (title.startsWith("لم يُسلَّم")) return title;
    return order.courierName ? `خرج به ${order.courierName} إلى الزبون` : "خرج إلى الزبون";
  }
  const day = pastDay(order.statusChangedAt);
  return title === "سُلّم" ? `وصل ${day}` : `${arrivedWord(title)}، ${day}`;
}

const MONTHS_WITHOUT_YEAR = 10 * 30 * 86_400_000;
/** «أمس» أو «27 كانون الأول». السنة تُكتب لما مضى عليه قرابة سنة، فقبلها لا يلتبس الشهر */
const pastDay = (iso: string): string =>
  Date.now() - new Date(iso).getTime() < MONTHS_WITHOUT_YEAR
    ? namedDay(isoDayOf(new Date(iso)))
    : formatDate(iso);

/** عنده: الفرق بين «لم يُرسل» و«ينتظر المندوب» هو ما ضيّعه في التطبيق القديم */
function atYours({ next, isPrinted, isHeldBack }: Order): string {
  if (isHeldBack) return "أبقيته عندك، فلا يأخذه المندوب";
  if (next?.step === "confirm_count") return "عدّه المندوب، وينتظر تأكيدك";
  if (!isPrinted) return "لم يُرسل بعد، وملصقه لم يُطبع";
  if (next?.step === "ask_courier") return "جاهز، ولم تطلب المندوب بعد";
  return "جاهز، وينتظر المندوب";
}

/** متى يصير «الصافي لك» له. نفس جمل تطبيقه هنا وفي chargeOfReturn: mobile/merchant where.dart */
export const whenYours = (place: OwnPlace): string =>
  place === "arrived" ? "صار في حسابك." : "يُحسب لك عندما يدفع الزبون.";

/** كم على صاحبه عن طلب يرجع إليه أو رجع. null لمن لا يرى الأجرة، ولما لا نعرفه */
export function chargeOfReturn({ back, siblings }: OwnShipment): string | null {
  if (!back || back.paidByCustomer === null) return null;
  const { owed, paidByCustomer: paid } = back;
  const said = [
    paid > 0 && `دفع الزبون أجرة التوصيل ${formatNumber(paid)}.`,
    owed === null && siblings.length > 0 && "أجرة الراجع تُعرف عندما تنتهي بقية طرود الطلب.",
    owed === 0 && "لا أجرة عليك.",
    !!owed &&
      (back.isCharged
        ? `حُسبت عليك أجرة الراجع ${formatNumber(owed)}.`
        : `تُحسب عليك أجرة الراجع ${formatNumber(owed)} عند رجوعه.`),
  ].filter(Boolean);
  return said.length > 0 ? said.join(" ") : null;
}

/** أين تُعمل خطوته التالية */
const STEP_AT: Partial<Record<OwnStep, string>> = {
  confirm_count: "/handover",
  ask_courier: "/handover",
  confirm_return: "/handover",
  collect: "/returns",
};
export const nextHref = ({ next, number }: Pick<OwnShipmentSummary, "next" | "number">): string =>
  (next && STEP_AT[next.step]) ?? `/orders/${number}`;

/** «وصل» كلمة مكانه في كل شاشاته، لا «سُلّم» */
export const arrivedWord = (title: string) => title.replace("سُلّم", "وصل");
