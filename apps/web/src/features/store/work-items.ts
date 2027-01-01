import type { ScanKind, StoreWorkItem } from "@dahab/shared";
import { counted } from "@dahab/shared";
import type { DotTone } from "@/components/ui";
import type { StartScan } from "@/features/scan/use-start-scan";
import { formatMoment, formatNumber } from "@/lib/format";

/** يدخل المخزن. ما عداه يخرج منه */
export const isIncoming = ({ kind }: StoreWorkItem): boolean =>
  kind === "arrive" || kind === "receive";

/** «أدخل ما وصل من التجار» سطر ثابت ولو لم ينتظر شيء، فلا يُعدّ عملاً */
export const hasWork = ({ waiting, done }: StoreWorkItem): boolean => waiting + done > 0;

/** يخرج في الصباح مع مندوبه، وكل ما عداه عمل الآن */
export const isMorning = ({ kind }: StoreWorkItem): boolean => kind === "go_out";

/** رحلة لها رقم فعلي. معرّف المندوب أو التاجر ليس رقم رحلة. */
export const tripOf = ({ kind, subjectId }: StoreWorkItem) =>
  kind === "arrive" || kind === "load" ? subjectId : null;

/** رحلة بدأت فعلاً ولم يبق طرد لمسحه. الرحلة الفارغة لا تنتظر الانطلاق. */
export const needsReview = (item: StoreWorkItem) =>
  tripOf(item) !== null && item.done > 0 && item.waiting === 0;

export const needsTrip = ({ kind, subjectId, waiting }: StoreWorkItem) =>
  kind === "load" && subjectId === null && waiting > 0;

const TITLES: Partial<Record<ScanKind, (subject: string) => string>> = {
  arrive: (from) => `استلم من ${from}`,
  receive: () => "أدخل ما وصل من التجار",
  load: (to) => `حمّل إلى ${to}`,
  go_out: (courier) => `خرّج ${courier}`,
  to_merchant: (merchant) => `سلّم راجع ${merchant}`,
  stocktake: () => "جرد المخزن",
};
export const titleOf = ({ kind, subject }: StoreWorkItem): string =>
  TITLES[kind]?.(subject ?? "") ?? "";

export function detailOf(item: StoreWorkItem): string {
  const { kind, waiting, done, at, isLate } = item;
  const number = tripOf(item);
  if (kind === "receive" && waiting === 0) return "افتحه لما يجلبه التاجر بنفسه";
  if (kind === "load" && number && !waiting && !done) return `رحلة ${number}، لم يُحمّل أي طرد بعد`;
  const count =
    done === 0
      ? counted(waiting, "shipment")
      : waiting === 0
        ? kind === "arrive"
          ? `وصلت كلها: ${formatNumber(done)}. أغلق المطابقة`
          : `حُمّلت كلها: ${formatNumber(done)}. بقي انطلاقها`
        : `${formatNumber(done)} من ${formatNumber(done + waiting)}`;
  const when = at && `${isLate ? "تأخرت عن موعدها" : "موعدها"} ${formatMoment(at)}`;
  const trip = number ? `رحلة ${number}` : needsTrip(item) ? "لم تُفتح لها رحلة" : null;
  return [count, trip, when].filter(Boolean).join("، ");
}

export const dotOf = ({ isLate, done }: StoreWorkItem): DotTone =>
  isLate ? "bad" : done > 0 ? "warn" : "none";

/** يمكن العمل عليه الآن. الرحلة التي لم يحن موعدها تنتظر */
export const isReady = (item: StoreWorkItem): boolean =>
  item.kind === "arrive"
    ? item.done > 0 || (item.at !== null && new Date(item.at) <= new Date())
    : hasWork(item);

/** ما يفتحه الضغط: مسح، أو الرحلة نفسها إذا اكتملت، أو رحلة جديدة لوجهة بلا رحلة */
export type WorkStep =
  | { is: "scan"; body: StartScan; back: string }
  | { is: "open"; href: string }
  | { is: "new_trip"; toBranchId: number };

export function stepOf(item: StoreWorkItem, branchId: number): WorkStep {
  const { kind, subjectId, toBranchId, waiting } = item;
  const base = { kind, branchId };
  if (kind === "load" || kind === "arrive") {
    if (subjectId === null) return { is: "new_trip", toBranchId: toBranchId ?? 0 };
    const trip = `/trips/${subjectId}`;
    if (waiting === 0) return { is: "open", href: trip };
    return { is: "scan", body: { ...base, tripId: Number(subjectId) }, back: trip };
  }
  const subject =
    subjectId === null
      ? {}
      : kind === "go_out"
        ? { courierId: subjectId }
        : { merchantId: Number(subjectId) };
  // المسح يفتح كشفاً لكل متجر، ومنه يُسلّم للتاجر أو يُرسل مع مندوب
  const back = kind === "to_merchant" ? `/handovers?kind=return&merchantId=${subjectId}` : "/store";
  return { is: "scan", body: { ...base, ...subject }, back };
}
